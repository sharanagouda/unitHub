import { getAuth } from 'firebase-admin/auth';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CALLABLE_OPTIONS } from './lib/callable';

interface DevSignInAsSeedData {
  uid: string;
}

function isDevSignInAsSeedData(data: unknown): data is DevSignInAsSeedData {
  return typeof data === 'object' && data !== null && typeof (data as Record<string, unknown>).uid === 'string';
}

/**
 * Mints a custom token for an already-seeded uid (scripts/seed-emulator.mjs's
 * owner-demo/tenant-demo/dual-demo) — lets local dev/manual testing "become"
 * one of those rich demo accounts despite anonymous sign-in having no way to
 * reach a specific uid on its own. Gated by FUNCTIONS_EMULATOR, which Firebase
 * sets automatically for every function running inside `firebase
 * emulators:start` and which a caller cannot forge — never true for a
 * deployed function, so this can never mint a token for an arbitrary uid in
 * production regardless of what a client claims.
 */
export const devSignInAsSeed = onCall<DevSignInAsSeedData>(CALLABLE_OPTIONS, async request => {
  if (process.env.FUNCTIONS_EMULATOR !== 'true') {
    throw new HttpsError('permission-denied', 'This is only available against the emulator.');
  }
  if (!isDevSignInAsSeedData(request.data)) {
    throw new HttpsError('invalid-argument', 'uid is required.');
  }

  const customToken = await getAuth().createCustomToken(request.data.uid);
  return { customToken };
});
