import { addMonthsToKey, toPeriodKey, type CalendarDate, type PeriodKey } from '../dates';
import { formatMoney, paise, type Paise } from '../money';
import type { RentPeriod, Tenancy } from '../types';
import { collectingPeriodKey, type RentCollection } from './collection';
import { withLineItems } from './periods';
import { withGeneratedPeriods } from './reminders';

/**
 * Splitting an owner's bill (tanker cleaning, a common-area repair) across
 * tenants: the owner keeps the whole bill as their own expense, and each
 * tenant's share becomes a line item on that tenant's rent period for the
 * chosen month. Line items already count towards what's expected and pending,
 * so the share shows up in the Ledger, Home, receipts and reminders with no
 * separate payment flow.
 */

/** `total` in `n` near-equal shares, exact to the paisa: the leftover paise
 *  go one each to the first shares, so the shares always add up to `total`. */
export function splitEvenly(total: Paise, n: number): Paise[] {
  if (n <= 0) return [];
  if (total < 0) throw new Error(`Cannot split a negative amount: ${total} paise`);
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => paise(base + (i < extra ? 1 : 0)));
}

/** "₹500 each", or "₹500.34 or ₹500.33 each" when it doesn't divide evenly. */
export function shareLabel(shares: readonly Paise[]): string {
  const hi = Math.max(...shares);
  const lo = Math.min(...shares);
  return hi === lo ? `${formatMoney(paise(hi))} each` : `${formatMoney(paise(hi))} or ${formatMoney(paise(lo))} each`;
}

/**
 * The months a bill can be added to on `today`: the month being collected
 * (the default) and the other of this month / last month. Later months have
 * no rent period yet, and older ones are long settled.
 */
export function splitMonthOptions(today: CalendarDate, mode: RentCollection): PeriodKey[] {
  const collecting = collectingPeriodKey(today, mode);
  const current = toPeriodKey(today);
  const other = collecting === current ? addMonthsToKey(current, -1) : current;
  return [collecting, other];
}

/** The tenancy's rent period for `monthKey` — the stored one, else the one
 *  it would generate — or undefined when the tenancy doesn't cover that month. */
export function periodForMonth(
  tenancy: Tenancy,
  periods: readonly RentPeriod[],
  monthKey: PeriodKey,
  today: CalendarDate,
): RentPeriod | undefined {
  return withGeneratedPeriods(tenancy, periods, today).find(p => p.key === monthKey);
}

export interface SplitPlanEntry {
  tenancyId: Tenancy['id'];
  /** The period with the share added; write it back whole if `isNew`. */
  period: RentPeriod;
  /** True when the period was never written and must be created. */
  isNew: boolean;
  sharePaise: Paise;
}

/**
 * Each tenancy's period for `monthKey` with its share of `totalPaise` added
 * as a line item. Tenancies are taken in id order, so the extra paise of an
 * uneven split always land on the same tenancies. Tenancies that don't cover
 * the month are left out (check with `periodForMonth` before offering them).
 */
export function planBillSplit(input: {
  tenancies: readonly Tenancy[];
  periods: readonly RentPeriod[];
  monthKey: PeriodKey;
  label: string;
  totalPaise: Paise;
  expenseId: string;
  today: CalendarDate;
}): SplitPlanEntry[] {
  const covered = [...input.tenancies]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .flatMap(t => {
      const period = periodForMonth(t, input.periods, input.monthKey, input.today);
      return period ? [{ tenancy: t, period }] : [];
    });
  const shares = splitEvenly(input.totalPaise, covered.length);
  const storedIds = new Set(input.periods.map(p => p.id));
  return covered.map(({ tenancy, period }, i) => {
    const sharePaise = shares[i] ?? paise(0);
    return {
      tenancyId: tenancy.id,
      period: withLineItems(period, [
        ...period.lineItems,
        { label: input.label, amountPaise: sharePaise, expenseId: input.expenseId },
      ]),
      isNew: !storedIds.has(period.id),
      sharePaise,
    };
  });
}

/** The period with the line item at `index` removed and expected recomputed. */
export function withoutLineItem(period: RentPeriod, index: number): RentPeriod {
  return withLineItems(
    period,
    period.lineItems.filter((_, i) => i !== index),
  );
}

/** "Rent ₹18,000 + Tanker cleaning ₹500", or undefined with no line items. */
export function chargesSummary(period: RentPeriod): string | undefined {
  if (period.lineItems.length === 0) return undefined;
  return [
    `Rent ${formatMoney(period.rentPaise)}`,
    ...period.lineItems.map(li => `${li.label} ${formatMoney(li.amountPaise)}`),
  ].join(' + ');
}
