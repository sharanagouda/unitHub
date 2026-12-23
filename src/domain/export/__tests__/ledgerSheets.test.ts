import { calendarDate, periodKey } from '../../dates';
import { ZERO, rupees } from '../../money';
import { asPaymentId, asRentPeriodId, asTenancyId } from '../../ids';
import { buildLedgerSheets } from '../ledgerSheets';
import type { Ledger, Payment, RentPeriod } from '../../types';

const d = (s: string) => calendarDate(s);

const march: RentPeriod = {
  id: asRentPeriodId('t1_2026-03'),
  tenancyId: asTenancyId('t1'),
  key: periodKey('2026-03'),
  from: d('2026-03-01'),
  to: d('2026-03-31'),
  dueDate: d('2026-03-05'),
  rentPaise: rupees(18_000),
  lineItems: [{ label: 'Maintenance', amountPaise: rupees(500) }],
  expectedPaise: rupees(18_500),
};

const ledger: Ledger = {
  rows: [{ period: march, paidPaise: rupees(18_500), pendingPaise: ZERO, status: 'paid' }],
  totalExpectedPaise: rupees(18_500),
  totalPaidPaise: rupees(28_500),
  totalPendingPaise: ZERO,
  creditPaise: rupees(10_000),
};

const payment: Payment = {
  id: asPaymentId('p1'),
  tenancyId: asTenancyId('t1'),
  amountPaise: rupees(28_500),
  paidOn: d('2026-03-03'),
  method: 'upi',
  allocations: [{ rentPeriodId: march.id, amountPaise: rupees(18_500) }],
};

describe('buildLedgerSheets', () => {
  const [history, payments] = buildLedgerSheets(ledger, [payment], { tenantName: 'Asha', generatedOn: d('2026-12-23') });

  it('History: one row a month with rent and charges apart, then totals and credit', () => {
    expect(history?.name).toBe('History');
    expect(history?.rows[0]).toEqual(['Rent history for Asha']);
    expect(history?.rows[4]).toEqual([
      'March 2026', '1 Mar 2026', '31 Mar 2026', '5 Mar 2026', 18_000, 500, 18_500, 18_500, 0, 'Paid', 'Maintenance 500',
    ]);
    expect(history?.rows[5]?.[0]).toBe('Total');
    expect(history?.rows[6]).toEqual(['Credit (paid ahead)', '', '', '', '', '', '', 10_000, '', '', '']);
    expect(history?.boldRows).toEqual([0, 3, 5, 6]);
  });

  it('Payments: date, amount as a number, method and the months it paid', () => {
    expect(payments?.rows[1]).toEqual(['3 Mar 2026', 28_500, 'UPI', 'March 2026', '', '']);
  });
});
