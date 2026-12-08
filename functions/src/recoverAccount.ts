import { getAuth } from 'firebase-admin/auth';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { CALLABLE_OPTIONS } from './lib/callable';
import { verifyPin } from './lib/pin';
import { evaluateRecoverAccount, nextAttemptState, type RecoveryCredentialSnapshot } from './logic/recoverAccount';

interface RecoverAccountData {
  phone: string;
  pin: string;
}

function isRecoverAccountData(data: unknown): data is RecoverAccountData {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as Record<string, unknown>;
  return typeof d.phone === 'string' && typeof d.pin === 'string';
}

/**
 * Phone + PIN → a custom token for the original uid. No `request.auth`
 * requirement — the caller's current (throwaway) anonymous session proves
 * nothing; the phone+PIN pair is the actual proof of identity here, same
 * as a bank PIN rather than a device credential. Rate-limited: see
 * logic/recoverAccount.ts's MAX_ATTEMPTS/LOCKOUT_MINUTES.
 */
export const recoverAccount = onCall<RecoverAccountData>(CALLABLE_OPTIONS, async request => {
  if (!isRecoverAccountData(request.data)) {
    throw new HttpsError('invalid-argument', 'phone and pin are required.');
  }

  const { phone, pin } = request.data;
  const now = new Date();

  const matchSnap = await db.collection('users').where('recoveryPhone', '==', phone).limit(1).get();
  const matchDoc = matchSnap.docs[0];
  const matchData = matchDoc?.data();

  const credential: RecoveryCredentialSnapshot | null = matchData
    ? {
        attempts: (matchData.recoveryAttempts as number | undefined) ?? 0,
        lockedUntil: (matchData.recoveryLockedUntil as { toDate: () => Date } | null | undefined)?.toDate() ?? null,
      }
    : null;

  // Skip the scrypt call entirely while already locked out — cheap
  // short-circuit, and avoids resetting the lockout clock on every guess.
  const alreadyLocked = !!credential?.lockedUntil && credential.lockedUntil > now;
  const pinMatches =
    !alreadyLocked && !!matchData && verifyPin(pin, matchData.recoveryPinHash as string, matchData.recoveryPinSalt as string);

  const decision = evaluateRecoverAccount({ pinMatches, now }, credential);

  if (!decision.ok) {
    if (matchDoc && credential && !alreadyLocked) {
      const next = nextAttemptState(credential.attempts, now);
      await matchDoc.ref.update({ recoveryAttempts: next.attempts, recoveryLockedUntil: next.lockedUntil });
    }
    throw new HttpsError(decision.error.code, decision.error.message);
  }

  // evaluateRecoverAccount only returns ok:true when it was given a
  // non-null credential, which only ever gets built from a real matchDoc.
  await matchDoc!.ref.update({ recoveryAttempts: 0, recoveryLockedUntil: null });
  const customToken = await getAuth().createCustomToken(matchDoc!.id);
  return { customToken };
});
