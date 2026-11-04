import { tenancyRentBucket, tenancyRentRow } from '../rent/status';
import { calendarDate, periodKey } from '../dates';
import { asPaymentId, asRentPeriodId, asTenancyId } from '../ids';
import { rupees, ZERO } from '../money';
import type { Payment, RentPeriod } from '../types';

const k = (s: string) => periodKey(s);
const d = (s: string) => calendarDate(s);

function period(over: Partial<RentPeriod> = {}): RentPeriod {
  return {
    id: asRentPeriodId('t1_2026-10'),
    tenancyId: asTenancyId('t1'),
    key: k('2026-10'),
    from: d('2026-10-01'),
    to: d('2026-10-31'),
    dueDate: d('2026-10-05'),
    rentPaise: rupees(18000),
    lineItems: [],
    expectedPaise: rupees(18000),
    ...over,
  };
}

function payment(over: Partial<Payment> = {}): Payment {
  return {
    id: asPaymentId('p1'),
    tenancyId: asTenancyId('t1'),
    amountPaise: rupees(18000),
    paidOn: d('2026-10-05'),
    method: 'upi',
    allocations: [{ rentPeriodId: asRentPeriodId('t1_2026-10'), amountPaise: rupees(18000) }],
    ...over,
  };
}

describe('tenancyRentBucket', () => {
  const t1 = asTenancyId('t1');

  it('returns the current-month period status, computed live from payments', () => {
    const periods = [period()];
    expect(tenancyRentBucket(t1, k('2026-10'), periods, [payment()])).toBe('paid');
  });

  it("returns 'none' when there is no period for this key — a brand-new tenancy", () => {
    expect(tenancyRentBucket(t1, k('2026-10'), [], [])).toBe('none');
  });

  it("returns 'none' when the tenancy has a period, but not for the requested key", () => {
    const periods = [period({ key: k('2026-09') })];
    expect(tenancyRentBucket(t1, k('2026-10'), periods, [])).toBe('none');
  });

  it('ignores another tenancy’s period for the same key', () => {
    const periods = [period({ tenancyId: asTenancyId('t2') })];
    expect(tenancyRentBucket(t1, k('2026-10'), periods, [])).toBe('none');
  });

  it('is pending with no payments', () => {
    expect(tenancyRentBucket(t1, k('2026-10'), [period()], [])).toBe('pending');
  });

  it('is partial once some, but not all, of the expected amount is paid', () => {
    const payments = [payment({ amountPaise: rupees(9000), allocations: [{ rentPeriodId: asRentPeriodId('t1_2026-10'), amountPaise: rupees(9000) }] })];
    expect(tenancyRentBucket(t1, k('2026-10'), [period()], payments)).toBe('partial');
  });

  // The actual bug this fixed: RentPeriodDoc.status/paidPaise are a
  // Firestore-only cache, written once at period-creation time and never
  // updated when a payment is recorded — so a stale stored "pending" status
  // must never leak into the bucket once the real payments say otherwise.
  // See status.ts's own doc comment.
  it('reflects a payment recorded after the period document was created, never a stale stored status', () => {
    const periods = [period()];
    expect(tenancyRentBucket(t1, k('2026-10'), periods, [])).toBe('pending');
    expect(tenancyRentBucket(t1, k('2026-10'), periods, [payment()])).toBe('paid');
  });
});

describe('tenancyRentRow', () => {
  const t1 = asTenancyId('t1');

  it('carries the pending amount alongside the status', () => {
    const payments = [payment({ amountPaise: rupees(9000), allocations: [{ rentPeriodId: asRentPeriodId('t1_2026-10'), amountPaise: rupees(9000) }] })];
    const row = tenancyRentRow(t1, k('2026-10'), [period()], payments);
    expect(row?.status).toBe('partial');
    expect(row?.pendingPaise).toBe(rupees(9000));
  });

  it('is undefined when there is no current-month period', () => {
    expect(tenancyRentRow(t1, k('2026-10'), [], [])).toBeUndefined();
  });

  it('has zero pending on a fully paid period', () => {
    const row = tenancyRentRow(t1, k('2026-10'), [period()], [payment()]);
    expect(row?.pendingPaise).toBe(ZERO);
  });
});
