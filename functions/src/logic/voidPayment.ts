import type { FunctionsErrorCode } from 'firebase-functions/v2/https';

/**
 * The decision tree behind "can this owner void this payment", kept pure
 * and Firestore-free — same reasoning as claimTenantInvite's and
 * endTenancy's own logic files. `../voidPayment.ts` is the only place that
 * touches Firestore or throws an HttpsError.
 */

export interface VoidPaymentInput {
  reason: string;
}

export interface PaymentSnapshotForVoid {
  ownerId: string;
  voided: boolean;
}

export interface VoidPaymentError {
  code: FunctionsErrorCode;
  message: string;
}

export type VoidPaymentDecision = { ok: true } | { ok: false; error: VoidPaymentError };

export function evaluateVoidPayment(
  callerUid: string,
  input: VoidPaymentInput,
  payment: PaymentSnapshotForVoid | null,
): VoidPaymentDecision {
  if (!payment) {
    return { ok: false, error: { code: 'not-found', message: 'This payment no longer exists.' } };
  }

  if (payment.ownerId !== callerUid) {
    return { ok: false, error: { code: 'permission-denied', message: 'This is not your payment.' } };
  }

  if (payment.voided) {
    return { ok: false, error: { code: 'failed-precondition', message: 'This payment has already been voided.' } };
  }

  if (input.reason.trim().length === 0) {
    return { ok: false, error: { code: 'invalid-argument', message: 'A reason is required.' } };
  }

  return { ok: true };
}
