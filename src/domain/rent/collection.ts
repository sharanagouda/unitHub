import { addMonthsToKey, toPeriodKey, type CalendarDate, type PeriodKey } from '@domain/dates';

/**
 * When an owner collects a month's rent (docs/DECISIONS.md #18):
 * - `arrears` (default) — after the month: November's rent is collected in
 *   December, so in December the Rent list/Home show November.
 * - `advance` — at the start of the month: December's rent in December.
 */
export type RentCollection = 'advance' | 'arrears';
export const DEFAULT_RENT_COLLECTION: RentCollection = 'arrears';

/** The period whose rent is being collected on `today`. */
export function collectingPeriodKey(today: CalendarDate, mode: RentCollection = DEFAULT_RENT_COLLECTION): PeriodKey {
  const current = toPeriodKey(today);
  return mode === 'arrears' ? addMonthsToKey(current, -1) : current;
}
