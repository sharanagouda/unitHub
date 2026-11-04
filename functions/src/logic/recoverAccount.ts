import type { FunctionsErrorCode } from 'firebase-functions/v2/https';

/**
 * The decision tree behind "does this phone+PIN recover an account", kept
 * pure and Firestore-free — same reasoning as every other `logic/` file.
 * `../recoverAccount.ts` looks the credential up by `recoveryPhone` and
 * verifies the PIN hash itself (crypto stays out of here, same reasoning
 * `redeemLinkCode.ts`'s own logic file gives for keeping lookups out of
 * the pure function); this only decides what the result means.
 */

export const MAX_ATTEMPTS = 5;
export const LOCKOUT_MINUTES = 15;
const MS_PER_MINUTE = 60 * 1000;

// Deliberately identical to the wrong-PIN message — a nonexistent phone
// number must not be distinguishable from a wrong PIN on a real one.
const GENERIC_ERROR = { code: 'permission-denied' as FunctionsErrorCode, message: 'Phone number or PIN is incorrect.' };

export interface RecoverAccountInput {
  pinMatches: boolean;
  now: Date;
}

export interface RecoveryCredentialSnapshot {
  attempts: number;
  lockedUntil: Date | null;
}

export interface RecoverAccountError {
  code: FunctionsErrorCode;
  message: string;
}

export type RecoverAccountDecision = { ok: true } | { ok: false; error: RecoverAccountError };

export function evaluateRecoverAccount(
  input: RecoverAccountInput,
  credential: RecoveryCredentialSnapshot | null,
): RecoverAccountDecision {
  if (!credential) {
    return { ok: false, error: GENERIC_ERROR };
  }

  if (credential.lockedUntil && credential.lockedUntil > input.now) {
    return { ok: false, error: { code: 'resource-exhausted', message: 'Too many attempts. Try again in a few minutes.' } };
  }

  if (!input.pinMatches) {
    return { ok: false, error: GENERIC_ERROR };
  }

  return { ok: true };
}

/** What to write back after a wrong PIN: one more strike, or — on hitting
 *  MAX_ATTEMPTS — a lockout window and a reset counter so the next cycle
 *  starts fresh once it expires. */
export function nextAttemptState(attempts: number, now: Date): { attempts: number; lockedUntil: Date | null } {
  const next = attempts + 1;
  if (next >= MAX_ATTEMPTS) {
    return { attempts: 0, lockedUntil: new Date(now.getTime() + LOCKOUT_MINUTES * MS_PER_MINUTE) };
  }
  return { attempts: next, lockedUntil: null };
}
