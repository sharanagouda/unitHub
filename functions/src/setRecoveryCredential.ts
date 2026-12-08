import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { hashPin } from './lib/pin';
import { db } from './lib/admin';
import { CALLABLE_OPTIONS } from './lib/callable';

interface SetRecoveryCredentialData {
  phone: string;
  pin: string;
  /** Grant the owner role in the same write — see the doc comment below. */
  becomeOwner?: boolean;
}

const PHONE_RE = /^\+91\d{10}$/;
const PIN_RE = /^\d{6}$/;

function isSetRecoveryCredentialData(data: unknown): data is SetRecoveryCredentialData {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as Record<string, unknown>;
  return (
    typeof d.phone === 'string' &&
    typeof d.pin === 'string' &&
    (d.becomeOwner === undefined || typeof d.becomeOwner === 'boolean')
  );
}

/**
 * Lets an owner set a phone + 6-digit PIN as their recovery credential —
 * the only way back into an anonymous account that's lost (see
 * recoverAccount.ts). Mandatory, not skippable, right after choosing the
 * owner role (RootNavigator's `needsRecovery` phase) — an owner who skips
 * it reproduces the exact unrecoverable-loss problem this exists to
 * prevent (docs/DECISIONS.md).
 *
 * `becomeOwner: true` grants the owner role in the *same* write as the
 * credential, creating the user doc if this is a brand-new sign-in. That's
 * how both "I'm an Owner" (RoleSelectScreen) and a tenant's "Become an owner
 * too" work: nothing is saved until the PIN is, so backing out of the
 * recovery form leaves the account exactly as it was — and an owner without
 * a recovery credential is never written in the first place.
 */
export const setRecoveryCredential = onCall<SetRecoveryCredentialData>(CALLABLE_OPTIONS, async request => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in first.');
  }
  if (!isSetRecoveryCredentialData(request.data)) {
    throw new HttpsError('invalid-argument', 'phone and pin are required.');
  }

  const { phone, pin, becomeOwner = false } = request.data;
  const uid = request.auth.uid;

  if (!PHONE_RE.test(phone)) {
    throw new HttpsError('invalid-argument', 'Phone number must be +91 followed by 10 digits.');
  }
  if (!PIN_RE.test(pin)) {
    throw new HttpsError('invalid-argument', 'PIN must be exactly 6 digits.');
  }

  // A phone number is the lookup key recoverAccount queries by — two
  // accounts sharing one would make that lookup ambiguous, so reject a
  // collision up front rather than silently picking whichever matches first.
  const collision = await db.collection('users').where('recoveryPhone', '==', phone).limit(1).get();
  if (!collision.empty && collision.docs[0]?.id !== uid) {
    throw new HttpsError('already-exists', 'This phone number is already used for another account’s recovery.');
  }

  const { hash, salt } = hashPin(pin);
  const recoveryFields = {
    recoveryPhone: phone,
    recoveryPinHash: hash,
    recoveryPinSalt: salt,
    recoveryAttempts: 0,
    recoveryLockedUntil: null,
  };
  const userRef = db.collection('users').doc(uid);
  if (becomeOwner) {
    await userRef.set({ id: uid, roles: FieldValue.arrayUnion('owner'), ...recoveryFields }, { merge: true });
  } else {
    await userRef.update(recoveryFields);
  }

  return { uid };
});
