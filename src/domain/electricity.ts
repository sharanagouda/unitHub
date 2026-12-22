import type { CalendarDate } from './dates';
import { paise, type Paise } from './money';

export interface ReadingInput {
  id: string;
  date: CalendarDate;
  /** Meter display, in units (kWh). */
  reading: number;
  ratePaise: number;
}

export interface ElectricityBill {
  /** The reading that closes this bill. */
  readingId: string;
  fromDate: CalendarDate;
  toDate: CalendarDate;
  previousReading: number;
  reading: number;
  /** Units used since the previous reading; null if the meter went backwards
   *  (replaced or mistyped) — no bill is guessed then. */
  unitsUsed: number | null;
  ratePaise: number;
  amountPaise: Paise | null;
}

/** Meter displays carry at most one decimal; keep float noise out of units. */
const roundUnits = (n: number): number => Math.round(n * 10) / 10;

/**
 * One bill per pair of consecutive readings, newest first. The rate is the
 * one entered with the closing reading. Readings on the same date keep the
 * order they were given in (callers pass createdAt order).
 */
export function electricityBills(readings: readonly ReadingInput[]): ElectricityBill[] {
  const sorted = readings
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.date < b.r.date ? -1 : a.r.date > b.r.date ? 1 : a.i - b.i))
    .map(x => x.r);

  const bills: ElectricityBill[] = [];
  for (let k = 1; k < sorted.length; k++) {
    const prev = sorted[k - 1]!;
    const cur = sorted[k]!;
    const used = roundUnits(cur.reading - prev.reading);
    const unitsUsed = used >= 0 ? used : null;
    bills.push({
      readingId: cur.id,
      fromDate: prev.date,
      toDate: cur.date,
      previousReading: prev.reading,
      reading: cur.reading,
      unitsUsed,
      ratePaise: cur.ratePaise,
      amountPaise: unitsUsed === null ? null : paise(Math.round(unitsUsed * cur.ratePaise)),
    });
  }
  return bills.reverse();
}

/** The latest reading, to prefill the next one's rate and show "last read". */
export function latestReading<T extends ReadingInput>(readings: readonly T[]): T | undefined {
  let best: T | undefined;
  for (const r of readings) if (!best || r.date >= best.date) best = r;
  return best;
}
