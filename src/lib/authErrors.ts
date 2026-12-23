import type { StringKey, Translate } from '@i18n';

/**
 * Firebase Auth errors arrive as `[auth/some-code] Developer-facing text…`
 * (e.g. invalid-verification-code's message talks about "multifactor"), so
 * the sign-in screens map the code to copy a person can act on instead of
 * showing the raw message.
 */
const MESSAGES: Record<string, string> = {
  'auth/invalid-verification-code': "That code isn't right. Check the SMS and try again.",
  'auth/code-expired': 'That code has expired. Tap "Resend code" to get a new one.',
  'auth/session-expired': 'That code has expired. Tap "Resend code" to get a new one.',
  'auth/invalid-phone-number': "That doesn't look like a valid mobile number.",
  'auth/missing-phone-number': 'Enter your mobile number.',
  'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
  'auth/quota-exceeded': "We can't send codes right now. Please try again later.",
  'auth/network-request-failed': "You're offline. Check your internet connection and try again.",
  'auth/user-disabled': 'This account has been disabled. Contact support.',
  // Email + password (free-plan owner accounts — lib/emailAccount.ts).
  'auth/email-already-in-use': 'This email already has an account. Tap "Sign in" instead.',
  'auth/credential-already-in-use': 'This email already has an account. Tap "Sign in" instead.',
  'auth/invalid-email': "That doesn't look like a valid email address.",
  'auth/weak-password': 'Choose a password with at least 6 characters.',
  'auth/missing-password': 'Enter your password.',
  'auth/wrong-password': "That email and password don't match.",
  'auth/invalid-credential': "That email and password don't match.",
  'auth/invalid-login-credentials': "That email and password don't match.",
  'auth/user-not-found': 'No account uses this email. Check it, or create a new account.',
  'auth/operation-not-allowed': "Email sign-in isn't switched on for this app yet. Please try again later.",
};

export function friendlyAuthError(err: unknown, fallback: string, t?: Translate): string {
  const code = typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined;
  if (typeof code !== 'string' || !MESSAGES[code]) return fallback;
  return t ? t(`authError.${code.slice('auth/'.length)}` as StringKey) : MESSAGES[code];
}

/** "+919876543210" → "+91 98765 43210"; anything else is returned as-is. */
export function formatIndianPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}
