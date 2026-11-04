import { useState } from 'react';
import type { ViewStyle } from 'react-native';
import { TextField } from './TextField';

interface Props {
  label: string;
  /** This app's CalendarDate ("YYYY-MM-DD") or '' — never a partial date. */
  value: string;
  /** Receives a complete "YYYY-MM-DD" once the typed date is valid, or ''
   *  while incomplete/invalid — same contract every existing date field's
   *  `DATE_RE.test(value)` check already assumed, so callers need no change
   *  beyond swapping the input component itself. */
  onChangeText: (value: string) => void;
  style?: ViewStyle;
}

const MIN_YEAR = 2000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toDisplay(value: string): string {
  const match = ISO_RE.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

function formatWithSlashes(digits: string): string {
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * DD/MM/YYYY masked entry over this app's internal CalendarDate
 * ("YYYY-MM-DD") representation — digits only (anything else typed or
 * pasted is stripped), auto-inserts "/" as the 3rd and 5th digits land,
 * and rejects a day over 31, a month over 12, or an implausible year
 * (≤2000) once all 8 digits are in. Deliberately not full calendar
 * correctness (e.g. 31 Feb isn't caught here) — just the bounds a typo is
 * likely to violate; real date math stays the rent engine's job.
 *
 * `display` is its own local state, seeded once from `value` at mount —
 * not kept in a useEffect synced to `value`, since an incomplete date
 * deliberately emits '' upward, and reacting to that would wipe out
 * whatever the user is still typing on every keystroke.
 */
export function DateField({ label, value, onChangeText, style }: Props) {
  const [display, setDisplay] = useState(() => toDisplay(value));

  const typedDigits = display.replace(/\D/g, '').length;
  const invalid = typedDigits === 8 && value === '';

  function handleChangeText(text: string) {
    const digits = text.replace(/\D/g, '').slice(0, 8);
    setDisplay(formatWithSlashes(digits));

    if (digits.length !== 8) {
      onChangeText('');
      return;
    }
    const day = Number(digits.slice(0, 2));
    const month = Number(digits.slice(2, 4));
    const year = Number(digits.slice(4, 8));
    const valid = day >= 1 && day <= 31 && month >= 1 && month <= 12 && year > MIN_YEAR;
    onChangeText(valid ? `${digits.slice(4, 8)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}` : '');
  }

  return (
    <TextField
      label={label}
      value={display}
      onChangeText={handleChangeText}
      placeholder="DD/MM/YYYY"
      keyboardType="number-pad"
      maxLength={10}
      {...(invalid ? { error: 'Enter a valid date (day 1–31, month 1–12).' } : {})}
      {...(style ? { style } : {})}
    />
  );
}
