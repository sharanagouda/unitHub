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
  if (!uid) throw new Error('Not signed in.');
  return uid;
}

/** Ends an active tenancy and stamps the tenant's ~12-month read window on its rent records. */
export async function endTenancyDirect(tenancyId: string, moveOutDate: string): Promise<void> {
  const uid = requireUid();
  const db = firestoreDb();
  const tenancyRef = doc(db, 'tenancies', tenancyId);
  const snap = await getDoc(tenancyRef);
  const tenancy = snap.exists() ? snap.data() : undefined;
  if (!tenancy) throw new Error('This tenancy no longer exists.');
  if (tenancy.ownerId !== uid) throw new Error('This is not your tenancy.');
  if (tenancy.status !== 'active') throw new Error('This tenancy has already ended.');
  if (!DATE_RE.test(moveOutDate)) throw new Error('Enter a valid move-out date.');
  if (moveOutDate < tenancy.moveInDate) throw new Error('Move-out date cannot be before move-in.');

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
  if (!payment) throw new Error('This payment no longer exists.');
  if (payment.ownerId !== uid) throw new Error('This is not your payment.');
  if (payment.voided) throw new Error('This payment has already been voided.');
  const trimmed = reason.trim();
  if (!trimmed) throw new Error('A reason is required.');

  const batch = writeBatch(db);
  batch.update(ref, { voided: true, voidedAt: serverTimestamp(), voidReason: trimmed, voidedBy: uid });
  await batch.commit();
}
