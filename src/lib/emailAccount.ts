import { currentT as t } from '@i18n';
import {
  EmailAuthProvider,
  linkWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from '@react-native-firebase/auth';
import { authInstance } from './auth';

/**
 * Email + password for free-plan owner accounts (lib/plan.ts) — Firebase's
 * email/password provider is free on the Spark plan and needs no Cloud
 * Function, unlike the phone+PIN recovery callables.
 *
 * The key move is *linking*, not signing up: the email credential is
 * attached to the current anonymous user, so the uid — and every document
 * keyed to it — stays the same. After a reinstall, signing in with the
 * email lands back on that uid and all its data.
 */

export const MIN_PASSWORD_LENGTH = 6; // Firebase's own minimum

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(raw));
}

/** Attaches email + password to the signed-in (anonymous) account, keeping its uid. */
export async function attachEmailToCurrentAccount(email: string, password: string): Promise<void> {
  const user = authInstance().currentUser;
  if (!user) throw new Error(t('common.notSignedIn'));
  await linkWithCredential(user, EmailAuthProvider.credential(normalizeEmail(email), password));
}

/** Signs in to an existing email account, replacing the throwaway anonymous session. */
export async function signInWithEmail(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(authInstance(), normalizeEmail(email), password);
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(authInstance(), normalizeEmail(email));
}
