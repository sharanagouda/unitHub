import { Timestamp, type DocumentData } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { CALLABLE_OPTIONS } from './lib/callable';
import { evaluateEndTenancy, type TenancySnapshotForEnd } from './logic/endTenancy';

interface EndTenancyData {
  tenancyId: string;
  moveOutDate: string;
}

function isEndTenancyData(data: unknown): data is EndTenancyData {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as Record<string, unknown>;
  return typeof d.tenancyId === 'string' && typeof d.moveOutDate === 'string';
}

function toTenancySnapshot(data: DocumentData): TenancySnapshotForEnd {
  return {
    ownerId: data.ownerId as string,
    status: data.status as string,
    moveInDate: data.moveInDate as string,
  };
}

/**
 * Ends an active tenancy in one atomic write, per docs/DECISIONS.md #10:
 * sets the tenancy's status/moveOutDate/accessExpiresAt, and backfills that
 * same accessExpiresAt onto every one of its existing rentPeriods and
 * rentPayments docs — a batch, not a transaction, since the number of
 * period/payment docs touched is unbounded (unlike claimTenantInvite's
 * fixed 3 docs, which fits a transaction's read-then-write shape better).
 */
export const endTenancy = onCall<EndTenancyData>(CALLABLE_OPTIONS, async request => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in first.');
  }
  if (!isEndTenancyData(request.data)) {
    throw new HttpsError('invalid-argument', 'tenancyId and moveOutDate are required.');
  }

  const { tenancyId, moveOutDate } = request.data;
  const uid = request.auth.uid;
  const tenancyRef = db.collection('tenancies').doc(tenancyId);

  const tenancySnap = await tenancyRef.get();
  const tenancyData = tenancySnap.exists ? tenancySnap.data() : undefined;

  const decision = evaluateEndTenancy(
    uid,
    { moveOutDate, now: new Date() },
    tenancyData ? toTenancySnapshot(tenancyData) : null,
  );

  if (!decision.ok) {
    throw new HttpsError(decision.error.code, decision.error.message);
  }

  const accessExpiresAt = Timestamp.fromMillis(decision.accessExpiresAtMillis);

  const [periodsSnap, paymentsSnap] = await Promise.all([
    db.collection('rentPeriods').where('tenancyId', '==', tenancyId).get(),
    db.collection('rentPayments').where('tenancyId', '==', tenancyId).get(),
  ]);

  const batch = db.batch();
  for (const doc of periodsSnap.docs) {
    batch.update(doc.ref, { accessExpiresAt });
  }
  for (const doc of paymentsSnap.docs) {
    batch.update(doc.ref, { accessExpiresAt });
  }
  batch.update(tenancyRef, { status: 'ended', moveOutDate, accessExpiresAt });
  await batch.commit();

  // The tenant's document photos aren't kept past move-out (DECISIONS #22).
  for (const name of ['tenancyDocumentFiles', 'tenancyDocuments']) {
    const snap = await db.collection(name).where('ownerId', '==', uid).where('tenancyId', '==', tenancyId).get();
    for (let i = 0; i < snap.docs.length; i += 400) {
      const del = db.batch();
      for (const doc of snap.docs.slice(i, i + 400)) del.delete(doc.ref);
      await del.commit();
    }
  }

  return { tenancyId };
});
