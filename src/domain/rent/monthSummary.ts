import type { CalendarDate, PeriodKey } from '../dates';
import { sum, type Paise } from '../money';
import type { Payment, RentPeriod, Tenancy } from '../types';
import { collectiblePeriods, collectingPeriodKey, type RentCollection } from './collection';
import { computeLedger } from './ledger';
import { withGeneratedPeriods } from './reminders';

export interface OwnerMonthSummary {
  monthKey: PeriodKey;
  expectedPaise: Paise;
  paidPaise: Paise;
  /** Active tenants who haven't paid this month in full. */
  pendingTenants: number;
}

/**
 * The month being collected, across all of an owner's active tenancies —
 * for the home-screen widget (DECISIONS #30). Includes months not written
 * yet (withGeneratedPeriods), and each tenancy's own payments only.
 */
export function ownerMonthSummary(
  tenancies: readonly Tenancy[],
  periods: readonly RentPeriod[],
  payments: readonly Payment[],
  today: CalendarDate,
  mode: RentCollection,
): OwnerMonthSummary {
  const monthKey = collectingPeriodKey(today, mode);
  const rows = tenancies
    .filter(t => t.status === 'active')
    .flatMap(t =>
      computeLedger(
        withGeneratedPeriods(t, periods, today).filter(p => p.key <= monthKey),
        payments.filter(p => p.tenancyId === t.id),
      ).rows.filter(r => r.period.key === monthKey),
    );
  return {
    monthKey,
    expectedPaise: sum(rows.map(r => r.period.expectedPaise)),
    paidPaise: sum(rows.map(r => r.paidPaise)),
    pendingTenants: rows.filter(r => r.pendingPaise > 0).length,
  };
}

export interface TenantOwed {
  amountPaise: Paise;
  /** The oldest unpaid month, and when it fell due (after the collection setting's shift). */
  oldestKey: PeriodKey;
  oldestDueDate: CalendarDate;
  /** The latest unpaid month, for the UPI note ("Rent November 2026"). */
  latestKey: PeriodKey;
}

/**
 * Everything a tenant owes on one tenancy today: months that have come up
 * for collection, including ones not written yet, minus their payments. The
 * tenant's "Pay by UPI" amount and widget both use it, so they match the
 * owner's Home (DECISIONS #30). Undefined when nothing is owed.
 */
export function tenantOwed(
  tenancy: Tenancy,
  periods: readonly RentPeriod[],
  payments: readonly Payment[],
  today: CalendarDate,
  mode: RentCollection,
): TenantOwed | undefined {
  const own = collectiblePeriods(withGeneratedPeriods(tenancy, periods, today), today, mode, tenancy.status === 'ended');
  const rows = computeLedger(
    own,
    payments.filter(p => p.tenancyId === tenancy.id),
  ).rows.filter(r => r.pendingPaise > 0 && r.period.dueDate <= today); // collectiblePeriods already moved due dates for arrears
  const oldest = rows[0];
  const latest = rows.at(-1);
  if (!oldest || !latest) return undefined;
  return {
    amountPaise: sum(rows.map(r => r.pendingPaise)),
    oldestKey: oldest.period.key,
    oldestDueDate: oldest.period.dueDate,
    latestKey: latest.period.key,
  };
}
