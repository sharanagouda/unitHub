import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { CALLABLE_OPTIONS } from './lib/callable';

/**
 * Lets an existing account (most likely tenant-only, signed up via
 * RoleSelectScreen) add the owner role to itself — the symmetric
 * counterpart to redeemLinkCode's `arrayUnion('tenant')`: someone who
 * already rents can also list a property of their own under the same
 * account, the same dual-role model AppNavigator's switch already
 * supports. `roles` is otherwise server-controlled (firestore.rules blocks
 * a client update that touches it — see src/data/schemas/user.ts), so this
 * one-line grant still needs to be a callable rather than a plain client
 * write.
 */
export const becomeOwner = onCall(CALLABLE_OPTIONS, async request => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in first.');
  }

  const uid = request.auth.uid;
  await db.collection('users').doc(uid).set({ id: uid, roles: FieldValue.arrayUnion('owner') }, { merge: true });

  return { uid };
});
