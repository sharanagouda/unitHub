import { FieldValue, type DocumentData } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { CALLABLE_OPTIONS } from './lib/callable';
import { evaluateRedeemLinkCode, type TenancySnapshotForRedeem } from './logic/redeemLinkCode';

interface RedeemLinkCodeData {
  code: string;
}

function isRedeemLinkCodeData(data: unknown): data is RedeemLinkCodeData {
  return typeof data === 'object' && data !== null && typeof (data as Record<string, unknown>).code === 'string';
}

function toTenancySnapshot(data: DocumentData): TenancySnapshotForRedeem {
  const linkCodeExpiresAt = data.linkCodeExpiresAt as { toDate: () => Date } | null | undefined;
  return {
    ownerId: data.ownerId as string,
    status: data.status as string,
    tenantUserId: (data.tenantUserId as string | null) ?? null,
    linkCodeExpiresAt: linkCodeExpiresAt ? linkCodeExpiresAt.toDate() : null,
  };
}

/**
 * The free-of-cost replacement for claimTenantInvite: redeems a short code
 * (minted by createLinkCode) instead of matching a Firebase-verified phone
 * number. Same transaction shape — re-read inside the transaction so two
 * devices redeeming the same code at once can't both succeed.
 *
 * Also doubles as recovery: an anonymous account has no way to re-prove
 * itself if it's lost (reinstall, signed out — see docs/DECISIONS.md #14),
 * so an owner can mint a fresh code for an ALREADY-claimed tenancy too. The
 * backfill after the transaction re-points every existing rentPeriod/
 * rentPayment's own `tenantUserId` at the new uid — those carry their own
 * copy (so a tenant's queries/rules checks never need a get() on the
 * tenancy), so reassigning just the tenancy doc would otherwise leave the
 * new account unable to see any of the old history. Unbounded in count, so
 * a batch after the transaction commits, not inside it — same precedent as
 * endTenancy.ts's own accessExpiresAt backfill.
 *
 * `personalExpenses` is the one thing this backfill still can't reach from
 * the owner's side alone — it has no `ownerId` and no owner-read path at
 * all (src/data/schemas/personalExpense.ts), by design. The Admin SDK can
 * still write it (bypasses rules), so a re-link also reassigns the
 * *previous* uid's personal expenses onto the new one — otherwise a tenant
 * who never set up their own phone+PIN recovery and gets re-linked by
 * their owner would get rent history back but silently lose their own
 * expense tracking forever, tied to an abandoned uid nobody can reach.
 */
export const redeemLinkCode = onCall<RedeemLinkCodeData>(CALLABLE_OPTIONS, async request => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in first.');
  }
  if (!isRedeemLinkCodeData(request.data)) {
    throw new HttpsError('invalid-argument', 'code is required.');
  }

  const { code } = request.data;
  const uid = request.auth.uid;
  const now = new Date();

  const result = await db.runTransaction(async tx => {
    const codeSnap = await tx.get(db.collection('tenancies').where('linkCode', '==', code).limit(1));
    const tenancyDoc = codeSnap.docs[0];
    const tenancyData = tenancyDoc?.data();

    // "One active owner at a time" — same query claimTenantInvite already
    // runs, both plain equality so no composite index is needed.
    const activeTenanciesSnap = await tx.get(
      db.collection('tenancies').where('tenantUserId', '==', uid).where('status', '==', 'active'),
    );
    const existingActiveOwnerIds = activeTenanciesSnap.docs.map(d => d.data().ownerId as string);

    const decision = evaluateRedeemLinkCode(
      { now, existingActiveOwnerIds },
      tenancyData ? toTenancySnapshot(tenancyData) : null,
    );

    if (!decision.ok) {
      return decision;
    }
    // evaluateRedeemLinkCode only returns ok:true when it was given a
    // non-null tenancy, so tenancyDoc/tenancyData are guaranteed here.
    const data = tenancyData!;
    const tenancyRef = tenancyDoc!.ref;

    const userRef = db.collection('users').doc(uid);
    const auditRef = db.collection('auditEvents').doc();
    const previousTenantUserId = (data.tenantUserId as string | null) ?? null;
    const isRelink = previousTenantUserId !== null;

    tx.update(tenancyRef, {
      tenantUserId: uid,
      claimedAt: FieldValue.serverTimestamp(),
      linkCode: null,
      linkCodeExpiresAt: null,
    });
    tx.set(userRef, { roles: FieldValue.arrayUnion('tenant') }, { merge: true });
    tx.set(auditRef, {
      ownerId: data.ownerId as string,
      tenancyId: tenancyRef.id,
      type: isRelink ? 'tenant_relinked' : 'tenant_linked',
      actorUid: uid,
      at: FieldValue.serverTimestamp(),
    });

    return { ok: true as const, tenancyId: tenancyRef.id, unitId: data.unitId as string, previousTenantUserId };
  });

  if (!result.ok) {
    throw new HttpsError(result.error.code, result.error.message);
  }

  // Unconditional, not just on a re-link: a payment/period recorded by the
  // owner before any tenant was ever linked carries tenantUserId: null at
  // write time, so even a first-time redeem can have history to backfill.
  const [periodsSnap, paymentsSnap] = await Promise.all([
    db.collection('rentPeriods').where('tenancyId', '==', result.tenancyId).get(),
    db.collection('rentPayments').where('tenancyId', '==', result.tenancyId).get(),
  ]);
  const backfill = db.batch();
  for (const doc of periodsSnap.docs) backfill.update(doc.ref, { tenantUserId: uid });
  for (const doc of paymentsSnap.docs) backfill.update(doc.ref, { tenantUserId: uid });

  // Re-link only, and only when it's actually a different uid (re-redeeming
  // one's own still-valid code is a no-op here either way): reassign the
  // abandoned uid's personal expenses too — see this function's doc comment.
  if (result.previousTenantUserId && result.previousTenantUserId !== uid) {
    const expensesSnap = await db
      .collection('personalExpenses')
      .where('tenantUserId', '==', result.previousTenantUserId)
      .get();
    for (const doc of expensesSnap.docs) backfill.update(doc.ref, { tenantUserId: uid });
  }

  await backfill.commit();

  return { tenancyId: result.tenancyId, unitId: result.unitId };
});
