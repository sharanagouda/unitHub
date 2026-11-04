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
};

export function friendlyAuthError(err: unknown, fallback: string): string {
  const code = typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined;
  return (typeof code === 'string' && MESSAGES[code]) || fallback;
}

/** "+919876543210" → "+91 98765 43210"; anything else is returned as-is. */
export function formatIndianPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}
