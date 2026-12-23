import { ZERO, add, floorZero, sub, sum, type Paise } from '../money';
import type {
  Ledger,
  Payment,
  PeriodLedgerRow,
  RentPeriod,
  RentPeriodStatus,
} from '../types';

function statusFor(expected: Paise, paid: Paise): RentPeriodStatus {
  if (paid >= expected) return 'paid';
  if (paid > 0) return 'partial';
  return 'pending';
}

/**
 * The single source of truth for what is owed.
 *
 * PRD Rule 4: balance is derived from payment records, never stored as a
 * mutable running total. `rentPeriod.paidPaise` in Firestore is a cache for
 * query performance; this function is what it must agree with, and what
 * reconciliation compares against.
 */
export function computeLedger(
  periods: readonly RentPeriod[],
  allPayments: readonly Payment[],
): Ledger {
  // A voided payment (owner-corrected via the voidPayment Cloud Function —
  // see docs/DECISIONS.md) stops counting everywhere at once: it must not
  // contribute to a period's paid amount, the totals below, or credit.
  const payments = allPayments.filter(p => !p.voided);
  const paidByPeriod = new Map<string, Paise>();

  for (const p of payments) {
    for (const a of p.allocations) {
      const prev = paidByPeriod.get(a.rentPeriodId) ?? ZERO;
      paidByPeriod.set(a.rentPeriodId, add(prev, a.amountPaise));
    }
  }

  // Money paid ahead — an advance recorded before its months exist, or an
  // overpayment — is what each payment left unallocated. Payments are
  // immutable, so instead of re-allocating them it's applied here, oldest
  // payment to oldest open month, every time the ledger is worked out.
  const credits = payments
    .map(p => ({ paidOn: p.paidOn, left: sub(p.amountPaise, sum(p.allocations.map(a => a.amountPaise))) }))
    .filter(c => c.left > 0)
    .sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : 0));

  const rows: PeriodLedgerRow[] = [...periods]
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))
    .map(period => {
      let paidPaise = paidByPeriod.get(period.id) ?? ZERO;
      const fromCredit: { paidOn: Payment['paidOn']; amountPaise: Paise }[] = [];
      for (const c of credits) {
        const owed = floorZero(sub(period.expectedPaise, paidPaise));
        if (owed <= 0) break;
        if (c.left <= 0) continue;
        const used = c.left < owed ? c.left : owed;
        c.left = sub(c.left, used);
        paidPaise = add(paidPaise, used);
        fromCredit.push({ paidOn: c.paidOn, amountPaise: used });
      }
      return {
        period,
        paidPaise,
        // Never negative: an overpaid period shows zero pending.
        pendingPaise: floorZero(sub(period.expectedPaise, paidPaise)),
        status: statusFor(period.expectedPaise, paidPaise),
        ...(fromCredit.length > 0 ? { fromCredit } : {}),
      };
    });

  return {
    rows,
    totalExpectedPaise: sum(rows.map(r => r.period.expectedPaise)),
    totalPaidPaise: sum(rows.map(r => r.paidPaise)),
    totalPendingPaise: sum(rows.map(r => r.pendingPaise)),
    // Whatever paid-ahead money is still left after the months due so far.
    creditPaise: sum(credits.map(c => c.left)),
  };
}

/** Rows still owing money, oldest first — the allocation target set. */
export const openRows = (ledger: Ledger): PeriodLedgerRow[] =>
  ledger.rows.filter(r => r.pendingPaise > 0);
