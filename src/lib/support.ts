/** Where users reach us — the same address as the Play listing and privacy policy. */
export const SUPPORT_EMAIL = 'Sharanu.mdl@gmail.com';

/** A pre-filled email for reporting a wrong translation. Kept in English: it's read by us, not the user. */
export function translationFeedbackUrl(languageName: string): string {
  const subject = `UnitHub translation fix: ${languageName}`;
  const body = ['Language: ' + languageName, 'Screen:', 'What it says now:', 'What it should say:', ''].join('\n');
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
