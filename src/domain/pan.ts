/** Indian PAN: 5 letters, 4 digits, 1 letter — "ABCDE1234F". */
const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/** Uppercases and strips anything that can't be part of a PAN, capped at 10. */
export function sanitizePan(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

export function isValidPan(pan: string): boolean {
  return PAN_PATTERN.test(pan);
}
