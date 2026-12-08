import { FieldValue, type DocumentData } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { CALLABLE_OPTIONS } from './lib/callable';
import { evaluateVoidPayment, type PaymentSnapshotForVoid } from './logic/voidPayment';

interface VoidPaymentData {
  paymentId: string;
  reason: string;
}

function isVoidPaymentData(data: unknown): data is VoidPaymentData {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as Record<string, unknown>;
  return typeof d.paymentId === 'string' && typeof d.reason === 'string';
}

function toPaymentSnapshot(data: DocumentData): PaymentSnapshotForVoid {
  return {
    ownerId: data.ownerId as string,
    voided: (data.voided as boolean | undefined) ?? false,
  };
}

/**
 * Corrects a wrongly-entered payment without ever editing or deleting it —
 * rentPayments are immutable from the client (firestore.rules: "a
 * correction is a server-written reversal plus an audit event, never an
 * edit in place"). Marks the payment voided; computeLedger already
 * excludes a voided payment from every total, so the period reverts to
 * pending/partial on its own. The owner re-records the correct payment
 * separately, through the existing Record Payment flow.
 */
export const voidPayment = onCall<VoidPaymentData>(CALLABLE_OPTIONS, async request => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in first.');
  }
  if (!isVoidPaymentData(request.data)) {
    throw new HttpsError('invalid-argument', 'paymentId and reason are required.');
  }

  const { paymentId, reason } = request.data;
  const uid = request.auth.uid;
  const paymentRef = db.collection('rentPayments').doc(paymentId);

  const paymentSnap = await paymentRef.get();
  const paymentData = paymentSnap.exists ? paymentSnap.data() : undefined;

  const decision = evaluateVoidPayment(uid, { reason }, paymentData ? toPaymentSnapshot(paymentData) : null);

  if (!decision.ok) {
    throw new HttpsError(decision.error.code, decision.error.message);
  }

  // Non-null because evaluateVoidPayment only returns ok:true for an
  // existing payment.
  const data = paymentData!;
  const auditRef = db.collection('auditEvents').doc();

  const batch = db.batch();
  batch.update(paymentRef, {
    voided: true,
    voidedAt: FieldValue.serverTimestamp(),
    voidReason: reason.trim(),
    voidedBy: uid,
  });
  batch.set(auditRef, {
    ownerId: data.ownerId as string,
    tenancyId: data.tenancyId as string,
    type: 'payment_voided',
    actorUid: uid,
    at: FieldValue.serverTimestamp(),
  });
  await batch.commit();

  return { paymentId };
});
