import { useState } from 'react';
import type { ViewStyle } from 'react-native';
import { TextField } from './TextField';
import { useT } from '@i18n';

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

/** [day, month, year] as typed — digits only, at most 2 / 2 / 4. */
type Segments = [string, string, string];
const CAPS = [2, 2, 4] as const;

const countSlashes = (t: string) => (t.match(/\//g) ?? []).length;
const digitsOf = (t: string) => t.replace(/\D/g, '');

function splitDisplay(display: string): Segments {
  const [d = '', m = '', y = ''] = display.split('/');
  return [d, m, y];
}

/** Fresh entry / paste with no separators: flow the digits into DD MM YYYY. */
function flow(digits: string): Segments {
  const d = digits.slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)];
}

/**
 * Turns the field's previous display plus the TextInput's new text into
 * day/month/year segments. Segment-aware on purpose: once the separators
 * exist, an edit inside one part (e.g. deleting the "3" of "13/12/2026")
 * stays in that part — re-flowing all the digits instead shifted every
 * later digit across the slashes ("1/12/2026" → "11/22/026").
 */
export function nextSegments(prev: string, text: string): Segments {
  const slashes = countSlashes(text);

  // Backspace over a separator: the digits are unchanged and one "/" is
  // gone. Delete the digit before that separator instead, so the key
  // does something visible rather than the "/" silently reappearing.
  if (slashes === countSlashes(prev) - 1 && digitsOf(text) === digitsOf(prev)) {
    let i = 0;
    while (i < text.length && text[i] === prev[i]) i++; // where the "/" was, in prev
    const segs = splitDisplay(prev);
    const k = countSlashes(prev.slice(0, i)) as 0 | 1;
    segs[k] = segs[k].slice(0, -1);
    return segs;
  }

  if (slashes === 0) return flow(digitsOf(text));

  const parts = text.split('/');
  const raw = [parts[0] ?? '', parts[1] ?? '', parts.slice(2).join('')].map(digitsOf);
  const out: Segments = ['', '', ''];
  let carry = '';
  for (let i = 0; i < 3; i++) {
    // Overflow from typing past a full part moves on only into an empty
    // next part (typing forward); it never pushes into digits already there.
    let seg = raw[i] === '' && carry ? carry : raw[i]!;
    carry = '';
    const cap = CAPS[i]!;
    if (seg.length > cap) {
      if (i < 2 && raw[i + 1] === '') carry = seg.slice(cap);
      seg = seg.slice(0, cap);
    }
    out[i] = seg;
  }
  return out;
}

function joinSegments([d, m, y]: Segments): string {
  if (y) return `${d}/${m}/${y}`;
  if (m) return `${d}/${m}`;
  return d;
}

/** The ISO date once day, month and a 4-digit year are in and plausible; else ''. */
function toIso([d, m, y]: Segments): string {
  if (!d || !m || y.length !== 4) return '';
  const day = Number(d);
  const month = Number(m);
  const year = Number(y);
  const valid = day >= 1 && day <= 31 && month >= 1 && month <= 12 && year > MIN_YEAR;
  return valid ? `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : '';
}

/**
 * DD/MM/YYYY masked entry over this app's internal CalendarDate
 * ("YYYY-MM-DD") representation — digits only (anything else typed or
 * pasted is stripped), auto-inserts "/" as the 3rd and 5th digits land,
 * and edits within one part never shift digits into another (see
 * nextSegments). A one-digit day or month ("1/12/2026") is accepted and
 * padded,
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
  const t = useT();
  const [display, setDisplay] = useState(() => toDisplay(value));

  const segments = splitDisplay(display);
  const complete = segments[0] !== '' && segments[1] !== '' && segments[2].length === 4;
  const invalid = complete && value === '';

  function handleChangeText(text: string) {
    const next = nextSegments(display, text);
    setDisplay(joinSegments(next));
    onChangeText(toIso(next));
  }

  return (
    <TextField
      label={label}
      value={display}
      onChangeText={handleChangeText}
      placeholder="DD/MM/YYYY"
      keyboardType="number-pad"
      maxLength={10}
      {...(invalid ? { error: t('date.invalid') } : {})}
      {...(style ? { style } : {})}
    />
  );
}
