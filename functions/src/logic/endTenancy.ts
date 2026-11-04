import type { FunctionsErrorCode } from 'firebase-functions/v2/https';

/**
 * The decision tree behind "can this owner end this tenancy", kept pure
 * and Firestore-free — same reasoning as claimTenantInvite's own logic
 * file: a security/consistency decision this central should be
 * unit-testable without an emulator. `../endTenancy.ts` is the only place
 * that touches Firestore or throws an HttpsError.
 */

const RETENTION_DAYS = 365;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface EndTenancyInput {
  moveOutDate: string;
  now: Date;
}

export interface TenancySnapshotForEnd {
  ownerId: string;
  status: string;
  moveInDate: string;
}

export interface EndTenancyError {
  code: FunctionsErrorCode;
  message: string;
}

export type EndTenancyDecision =
  | { ok: true; accessExpiresAtMillis: number }
  | { ok: false; error: EndTenancyError };

export function evaluateEndTenancy(
  callerUid: string,
  input: EndTenancyInput,
  tenancy: TenancySnapshotForEnd | null,
): EndTenancyDecision {
  if (!tenancy) {
    return { ok: false, error: { code: 'not-found', message: 'This tenancy no longer exists.' } };
  }

  if (tenancy.ownerId !== callerUid) {
    return { ok: false, error: { code: 'permission-denied', message: 'This is not your tenancy.' } };
  }

  if (tenancy.status !== 'active') {
    return { ok: false, error: { code: 'failed-precondition', message: 'This tenancy has already ended.' } };
  }

  if (!DATE_RE.test(input.moveOutDate)) {
    return { ok: false, error: { code: 'invalid-argument', message: 'moveOutDate must be YYYY-MM-DD.' } };
  }

  if (input.moveOutDate < tenancy.moveInDate) {
    return { ok: false, error: { code: 'invalid-argument', message: 'Move-out date cannot be before move-in.' } };
  }

  const moveOutMillis = new Date(input.moveOutDate).getTime();
  return { ok: true, accessExpiresAtMillis: moveOutMillis + RETENTION_DAYS * MS_PER_DAY };
}
