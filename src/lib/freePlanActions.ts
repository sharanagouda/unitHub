import { currentT as t } from '@i18n';
import { Timestamp, collection, doc, getDoc, getDocs, query, serverTimestamp, where, writeBatch } from '@react-native-firebase/firestore';
import { firestoreDb } from '@data/firestore';
import { authInstance } from './auth';
import { deleteAllTenancyDocuments } from './tenancyDocuments';

/**
 * Free-plan (no Cloud Functions) versions of the endTenancy and voidPayment
 * callables — the same writes, made by the owner's own client and limited
 * by firestore.rules to exactly these fields (docs/DECISIONS.md #21). The
 * checks mirror functions/src/logic/endTenancy.ts and voidPayment.ts.
 */

const RETENTION_DAYS = 365;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Well under Firestore's 500-writes-per-batch limit. */
const BATCH_SIZE = 400;

function requireUid(): string {
  const uid = authInstance().currentUser?.uid;
  if (!uid) throw new Error(t('common.notSignedIn'));
  return uid;
}

/** Ends an active tenancy and stamps the tenant's ~12-month read window on its rent records. */
export async function endTenancyDirect(tenancyId: string, moveOutDate: string): Promise<void> {
  const uid = requireUid();
  const db = firestoreDb();
  const tenancyRef = doc(db, 'tenancies', tenancyId);
  const snap = await getDoc(tenancyRef);
  const tenancy = snap.exists() ? snap.data() : undefined;
  if (!tenancy) throw new Error(t('common.tenancyGone'));
  if (tenancy.ownerId !== uid) throw new Error(t('actions.notYourTenancy'));
  if (tenancy.status !== 'active') throw new Error(t('actions.alreadyEnded'));
  if (!DATE_RE.test(moveOutDate)) throw new Error(t('actions.badMoveOut'));
  if (moveOutDate < tenancy.moveInDate) throw new Error(t('actions.moveOutBeforeIn'));

  const accessExpiresAt = Timestamp.fromMillis(new Date(moveOutDate).getTime() + RETENTION_DAYS * MS_PER_DAY);

  const [periods, payments] = await Promise.all(
    ['rentPeriods', 'rentPayments'].map(name =>
      getDocs(query(collection(db, name), where('ownerId', '==', uid), where('tenancyId', '==', tenancyId))),
    ),
  );
  const refs = [...(periods?.docs ?? []), ...(payments?.docs ?? [])].map(d => d.ref);
  for (let i = 0; i < refs.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(i, i + BATCH_SIZE)) batch.update(ref, { accessExpiresAt });
    await batch.commit();
  }
  // The tenancy last, so an interrupted run leaves it active and retryable.
  const last = writeBatch(db);
  last.update(tenancyRef, { status: 'ended', moveOutDate, accessExpiresAt });
  await last.commit();
  // The tenant's document photos aren't kept past move-out (DECISIONS #22).
  // After the tenancy write, so a failure here never blocks the move-out;
  // anything left is still removed by the account-deletion sweep.
  await deleteAllTenancyDocuments(uid, tenancyId).catch(() => {});
}

/** Marks a wrongly-entered payment voided — it stays visible, but counts for nothing. */
export async function voidPaymentDirect(paymentId: string, reason: string): Promise<void> {
  const uid = requireUid();
  const db = firestoreDb();
  const ref = doc(db, 'rentPayments', paymentId);
  const snap = await getDoc(ref);
  const payment = snap.exists() ? snap.data() : undefined;
  if (!payment) throw new Error(t('actions.paymentGone'));
  if (payment.ownerId !== uid) throw new Error(t('actions.notYourPayment'));
  if (payment.voided) throw new Error(t('actions.alreadyVoided'));
  const trimmed = reason.trim();
  if (!trimmed) throw new Error(t('actions.needReason'));

  const batch = writeBatch(db);
  batch.update(ref, { voided: true, voidedAt: serverTimestamp(), voidReason: trimmed, voidedBy: uid });
  await batch.commit();
}

// --- tenant invite codes (free plan, DECISIONS #24) --------------------------

/** 8 characters, no look-alikes (0/O, 1/I/L). Must match firestore.rules' codeFormatOk. */
export const FREE_LINK_CODE_LENGTH = 8;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_TTL_MS = 48 * 60 * 60 * 1000;

function randomCode(): string {
  const bytes = new Uint8Array(FREE_LINK_CODE_LENGTH);
  globalThis.crypto?.getRandomValues?.(bytes);
  let out = '';
  for (let i = 0; i < FREE_LINK_CODE_LENGTH; i++) {
    // getRandomValues is present on Hermes; Math.random only as a fallback.
    const n = bytes[i] || Math.floor(Math.random() * 256);
    out += CODE_ALPHABET[n % CODE_ALPHABET.length];
  }
  return out;
}

/** Issues (or replaces) a tenancy's invite code — the free-plan createLinkCode. */
export async function createLinkCodeDirect(tenancyId: string): Promise<{ code: string; expiresAtMillis: number }> {
  const uid = requireUid();
  const db = firestoreDb();
  const tenancyRef = doc(collection(db, 'tenancies'), tenancyId);
  const snap = await getDoc(tenancyRef);
  const tenancy = snap.exists() ? snap.data() : undefined;
  if (!tenancy) throw new Error(t('common.tenancyGone'));
  if (tenancy.ownerId !== uid) throw new Error(t('actions.notYourTenancy'));
  if (tenancy.status !== 'active') throw new Error(t('actions.codeNeedsActive'));

  const codes = collection(db, 'linkCodes');
  const code = randomCode();
  const expiresAtMillis = Date.now() + CODE_TTL_MS;
  const expiresAt = Timestamp.fromMillis(expiresAtMillis);

  const batch = writeBatch(db);
  const old = typeof tenancy.linkCode === 'string' ? tenancy.linkCode : null;
  if (old && old !== code) {
    const oldSnap = await getDoc(doc(codes, old)).catch(() => undefined);
    if (oldSnap?.exists()) batch.delete(doc(codes, old));
  }
  batch.set(doc(codes, code), { ownerId: uid, tenancyId, expiresAt });
  batch.update(tenancyRef, { linkCode: code, linkCodeExpiresAt: expiresAt });
  await batch.commit();
  return { code, expiresAtMillis };
}

/** Links the signed-in user to the tenancy a code points at — the free-plan redeemLinkCode. */
export async function redeemLinkCodeDirect(rawCode: string): Promise<{ tenancyId: string }> {
  const uid = requireUid();
  const db = firestoreDb();
  const code = rawCode.trim().toUpperCase();
  const notFound = t('actions.codeInvalid');
  if (code.length !== FREE_LINK_CODE_LENGTH) throw new Error(notFound);

  const codeRef = doc(collection(db, 'linkCodes'), code);
  const codeSnap = await getDoc(codeRef);
  const link = codeSnap.exists() ? codeSnap.data() : undefined;
  if (!link) throw new Error(notFound);
  if (link.expiresAt.toDate().getTime() < Date.now()) throw new Error(t('actions.codeExpired'));
  const tenancyId: string = link.tenancyId;

  // Same guard as the callable: one account can't be the active tenant of
  // two different owners at once.
  const mine = await getDocs(query(collection(db, 'tenancies'), where('tenantUserId', '==', uid)));
  const conflict = (mine?.docs ?? []).some(d => {
    const tn = d.data();
    return d.id !== tenancyId && tn.status === 'active' && tn.ownerId !== link.ownerId;
  });
  if (conflict) throw new Error(t('actions.codeOtherOwner'));

  const claim = writeBatch(db);
  claim.update(doc(collection(db, 'tenancies'), tenancyId), {
    tenantUserId: uid,
    claimedAt: serverTimestamp(),
    linkCode: null,
    linkCodeExpiresAt: null,
  });
  claim.delete(codeRef);
  try {
    await claim.commit();
  } catch {
    // The rules refuse a code that was just replaced, used or expired.
    throw new Error(t('actions.codeUsed'));
  }

  // Only UI depends on the role; failures past this point don't undo the link.
  const userRef = doc(collection(db, 'users'), uid);
  const userSnap = await getDoc(userRef);
  const roles: string[] = (userSnap.exists() ? userSnap.data()?.roles : undefined) ?? [];
  if (!roles.includes('tenant')) {
    const roleBatch = writeBatch(db);
    if (userSnap.exists()) roleBatch.update(userRef, { roles: [...roles, 'tenant'] });
    else roleBatch.set(userRef, { id: uid, roles: ['tenant'] });
    await roleBatch.commit();
  }

  // Stamp this account on rent records made before it was linked (or under a lost account).
  const [periods, payments] = await Promise.all(
    ['rentPeriods', 'rentPayments'].map(name => getDocs(query(collection(db, name), where('tenancyId', '==', tenancyId)))),
  );
  const stale = [...(periods?.docs ?? []), ...(payments?.docs ?? [])].filter(d => d.data().tenantUserId !== uid);
  for (let i = 0; i < stale.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const d of stale.slice(i, i + BATCH_SIZE)) batch.update(d.ref, { tenantUserId: uid });
    await batch.commit();
  }
  return { tenancyId };
}
