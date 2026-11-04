/**
 * `keyboardType="decimal-pad"`/`"number-pad"` only picks which soft
 * keyboard shows — it never actually blocks other input (a hardware
 * keyboard, the simulator's own keyboard, or a paste can still inject
 * letters/symbols), so every numeric TextField needs its own
 * `onChangeText` sanitizing, same spirit as the phone-digit fields already
 * doing `text.replace(/\D/g, '')` inline.
 */

/** Digits only — due day, phone digits, OTP. */
export function sanitizeDigits(text: string): string {
  return text.replace(/\D/g, '');
}

/** Digits plus at most one decimal point — amounts, which `rupees()`
 *  rounds to the nearest paisa, so fractional rupees are meaningful. A
 *  second "." is dropped rather than rejecting the whole keystroke. */
export function sanitizeDecimal(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const firstDot = cleaned.indexOf('.');
  if (firstDot === -1) return cleaned;
  return cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
}
