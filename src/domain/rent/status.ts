import type { PeriodKey } from '../dates';
import type { TenancyId } from '../ids';
import type { Payment, PeriodLedgerRow, RentPeriod, RentPeriodStatus } from '../types';
import { computeLedger } from './ledger';

export type TenancyRentBucket = RentPeriodStatus | 'none';

/**
 * A tenancy's CURRENT-MONTH ledger row, computed live via `computeLedger` —
 * the same "single source of truth" function the Ledger detail screen
 * itself uses — rather than trusting `RentPeriodDoc.status`/`paidPaise`.
 * Those fields are a Firestore-only cache written once at period-creation
 * time and never updated when a payment is recorded (see computeLedger's
 * own doc comment), so reading them directly would show a tenancy as
 * "Pending" in a list even after the Ledger itself shows it fully Paid —
 * the two screens would disagree about the same data.
 *
 * Filters by both tenancyId and periodKey internally, so callers pass the
 * full rentPeriodsByOwner()/rentPaymentsByOwner() results, not a
 * pre-filtered slice. Undefined when there's no period for this key (just
 * created, or ended before this month ever got one).
 */
export function tenancyRentRow(
  tenancyId: TenancyId,
  periodKey: PeriodKey,
  periods: readonly RentPeriod[],
  payments: readonly Payment[],
): PeriodLedgerRow | undefined {
  return computeLedger(periods, payments).rows.find(
    r => r.period.tenancyId === tenancyId && r.period.key === periodKey,
  );
}

/** Buckets a tenancy by its current-month row's status — 'none' when
 *  `tenancyRentRow` finds no row, which matches no Paid/Partial/Pending
 *  filter, only "All". */
export function tenancyRentBucket(
  tenancyId: TenancyId,
  periodKey: PeriodKey,
  periods: readonly RentPeriod[],
  payments: readonly Payment[],
): TenancyRentBucket {
  return tenancyRentRow(tenancyId, periodKey, periods, payments)?.status ?? 'none';
}
