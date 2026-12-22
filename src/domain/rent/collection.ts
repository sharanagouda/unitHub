import { addMonths, addMonthsToKey, toPeriodKey, type CalendarDate, type PeriodKey } from '@domain/dates';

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

/**
 * The periods a ledger should show on `today`: under `arrears`, a month's
 * rent is due in the month after it (November's by the due day in
 * December), and the current month isn't shown until it comes up for
 * collection. An ended tenancy keeps every period — its last month is
 * settled at move-out.
 */
export function collectiblePeriods<P extends { key: PeriodKey; dueDate: CalendarDate }>(
  periods: readonly P[],
  today: CalendarDate,
  mode: RentCollection,
  ended: boolean,
): P[] {
  const shifted = mode === 'arrears' ? periods.map(p => ({ ...p, dueDate: addMonths(p.dueDate, 1) })) : [...periods];
  if (ended) return shifted;
  const last = collectingPeriodKey(today, mode);
  return shifted.filter(p => p.key <= last);
}

/** A tenancy's collection setting, or the default when it predates the field. */
export function tenancyCollection(t: { rentCollection?: RentCollection | undefined }): RentCollection {
  return t.rentCollection ?? DEFAULT_RENT_COLLECTION;
}

/** When a period's rent is actually due under `mode` (a month later under arrears). */
export function effectiveDueDate(dueDate: CalendarDate, mode: RentCollection): CalendarDate {
  return mode === 'arrears' ? addMonths(dueDate, 1) : dueDate;
}
