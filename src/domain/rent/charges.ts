import { addMonthsToKey, periodKeyLabel, type PeriodKey } from '../dates';
import { formatMoney, sum, type Paise } from '../money';
import type { LineItem, RentPeriod } from '../types';

/**
 * A charge on top of rent that the owner and tenant agreed on — maintenance
 * ₹500 a month, a fixed water charge — kept on the tenancy, so two houses of
 * the same owner can differ (one pays water, the other has it in the rent).
 *
 * It applies to every month from `fromKey` to `toKey` (open-ended when
 * unset). A charge for one month only has `toKey === fromKey`. Each month's
 * rent period carries the charges in force for it as line items tagged with
 * `chargeId`, next to any one-off line items such as a share of a split bill.
 *
 * Changing the amount or stopping "from a month" ends the charge the month
 * before and, for a change, starts a new one — so earlier months keep what
 * they were charged.
 */
export interface RecurringCharge {
  id: string;
  label: string;
  amountPaise: Paise;
  fromKey: PeriodKey;
  toKey?: PeriodKey | undefined;
}

export const appliesTo = (c: RecurringCharge, key: PeriodKey): boolean =>
  c.fromKey <= key && (c.toKey === undefined || key <= c.toKey);

/** The line items the charges in force for `key` put on that month. */
export function chargeLineItems(charges: readonly RecurringCharge[], key: PeriodKey): LineItem[] {
  return charges
    .filter(c => appliesTo(c, key))
    .map(c => ({ label: c.label, amountPaise: c.amountPaise, chargeId: c.id }));
}

/** The period with its charge line items replaced by those in force for its
 *  month; other line items (e.g. a split bill's share) are kept. */
export function withCharges(period: RentPeriod, charges: readonly RecurringCharge[]): RentPeriod {
  const lineItems = [...chargeLineItems(charges, period.key), ...period.lineItems.filter(li => li.chargeId === undefined)];
  return { ...period, lineItems, expectedPaise: sum([period.rentPaise, ...lineItems.map(li => li.amountPaise)]) };
}

const sameItems = (a: readonly LineItem[], b: readonly LineItem[]) =>
  a.length === b.length &&
  a.every(
    (x, i) =>
      x.label === b[i]?.label &&
      x.amountPaise === b[i]?.amountPaise &&
      x.chargeId === b[i]?.chargeId &&
      x.expenseId === b[i]?.expenseId,
  );

/** The periods whose line items change under `charges`, already updated. */
export function periodsToSync<P extends RentPeriod>(periods: readonly P[], charges: readonly RecurringCharge[]): P[] {
  return periods.flatMap(p => {
    const next = withCharges(p, charges);
    return sameItems(p.lineItems, next.lineItems) ? [] : [{ ...p, lineItems: next.lineItems, expectedPaise: next.expectedPaise }];
  });
}

/** Adds a charge. */
export function addCharge(charges: readonly RecurringCharge[], charge: RecurringCharge): RecurringCharge[] {
  return [...charges, charge];
}

/**
 * The charge at a new amount from `fromKey` on. From its first month or
 * earlier, that's a correction of the charge itself; later, the old amount
 * ends the month before and `newId` carries the new one.
 */
export function changeChargeFrom(
  charges: readonly RecurringCharge[],
  id: string,
  fromKey: PeriodKey,
  amountPaise: Paise,
  newId: string,
): RecurringCharge[] {
  return charges.flatMap(c => {
    if (c.id !== id) return [c];
    if (fromKey <= c.fromKey) return [{ ...c, amountPaise }];
    if (c.toKey !== undefined && fromKey > c.toKey) return [c];
    return [
      { ...c, toKey: addMonthsToKey(fromKey, -1) },
      { id: newId, label: c.label, amountPaise, fromKey, ...(c.toKey !== undefined ? { toKey: c.toKey } : {}) },
    ];
  });
}

/** No more charge from `fromKey` on; from its first month or earlier, the
 *  charge is removed altogether. */
export function stopChargeFrom(charges: readonly RecurringCharge[], id: string, fromKey: PeriodKey): RecurringCharge[] {
  return charges.flatMap(c => {
    if (c.id !== id) return [c];
    if (fromKey <= c.fromKey) return [];
    if (c.toKey !== undefined && fromKey > c.toKey) return [c];
    return [{ ...c, toKey: addMonthsToKey(fromKey, -1) }];
  });
}

/** "₹500/month · from Mar 2026", "₹300 · December 2026 only",
 *  "₹500/month · Mar 2026 – May 2026". */
export function chargeTerms(c: RecurringCharge): string {
  const short = (k: PeriodKey) => {
    const label = periodKeyLabel(k);
    return `${label.slice(0, 3)} ${label.slice(-4)}`;
  };
  if (c.toKey === c.fromKey) return `${formatMoney(c.amountPaise)} · ${periodKeyLabel(c.fromKey)} only`;
  const span = c.toKey === undefined ? `from ${short(c.fromKey)}` : `${short(c.fromKey)} – ${short(c.toKey)}`;
  return `${formatMoney(c.amountPaise)}/month · ${span}`;
}

/** Charges still in force on or after `key` (current and upcoming), and
 *  those that ended before it. */
export function splitByCurrent(
  charges: readonly RecurringCharge[],
  key: PeriodKey,
): { current: RecurringCharge[]; past: RecurringCharge[] } {
  const current = charges.filter(c => c.toKey === undefined || c.toKey >= key);
  return { current, past: charges.filter(c => !current.includes(c)) };
}
