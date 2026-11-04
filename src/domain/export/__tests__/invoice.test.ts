import { calendarDate, periodKey } from '../../dates';
import { ZERO, rupees } from '../../money';
import { asPaymentId, asRentPeriodId, asTenancyId } from '../../ids';
import { formatPeriodInvoiceHtml } from '../invoice';
import type { Payment, PeriodLedgerRow, RentPeriod } from '../../types';

const d = (s: string) => calendarDate(s);
const PERIOD_ID = asRentPeriodId('t1_2026-03');

function period(over: Partial<RentPeriod> = {}): RentPeriod {
  return {
    id: PERIOD_ID,
    tenancyId: asTenancyId('t1'),
    key: periodKey('2026-03'),
    from: d('2026-03-01'),
    to: d('2026-03-31'),
    dueDate: d('2026-03-05'),
    rentPaise: rupees(18_000),
    lineItems: [],
    expectedPaise: rupees(18_000),
    ...over,
  };
}

function row(over: Partial<PeriodLedgerRow> = {}): PeriodLedgerRow {
  return {
    period: period(),
    paidPaise: ZERO,
    pendingPaise: rupees(18_000),
    status: 'pending',
    ...over,
  };
}

function payment(over: Partial<Payment> = {}): Payment {
  return {
    id: asPaymentId('p1'),
    tenancyId: asTenancyId('t1'),
    amountPaise: rupees(18_000),
    paidOn: d('2026-03-05'),
    method: 'upi',
    allocations: [{ rentPeriodId: PERIOD_ID, amountPaise: rupees(18_000) }],
    ...over,
  };
}

const META = { tenantName: 'Rahul' };

describe('formatPeriodInvoiceHtml', () => {
  it('never contains an official-looking receipt number, PAN or revenue stamp', () => {
    const html = formatPeriodInvoiceHtml(row({ paidPaise: rupees(18_000), status: 'paid' }), [payment()], META);
    expect(html).not.toMatch(/UH-\d{8}-\d{3}/);
    expect(html).not.toMatch(/PAN/i);
    expect(html).not.toMatch(/revenue stamp/i);
    expect(html).toContain('This is an informal summary, not a numbered receipt.');
  });

  it('shows "no payments" for a fully pending period', () => {
    const html = formatPeriodInvoiceHtml(row(), [], META);
    expect(html).toContain('No payments recorded for this period yet.');
  });

  it('lists each payment with its own date, method and amount', () => {
    const cash = payment({
      id: asPaymentId('p-cash'),
      method: 'cash',
      paidOn: d('2026-03-02'),
      amountPaise: rupees(10_000),
      allocations: [{ rentPeriodId: PERIOD_ID, amountPaise: rupees(10_000) }],
    });
    const upi = payment({
      id: asPaymentId('p-upi'),
      method: 'upi',
      paidOn: d('2026-03-20'),
      amountPaise: rupees(8_000),
      allocations: [{ rentPeriodId: PERIOD_ID, amountPaise: rupees(8_000) }],
    });
    const html = formatPeriodInvoiceHtml(
      row({ paidPaise: rupees(18_000), pendingPaise: ZERO, status: 'paid' }),
      [cash, upi],
      META,
    );
    expect(html).toContain('Cash');
    expect(html).toContain('₹10,000');
    expect(html).toContain('UPI');
    expect(html).toContain('₹8,000');
  });

  it('uses only the allocated slice of a lump-sum payment spanning multiple periods', () => {
    const lumpSum = payment({
      amountPaise: rupees(36_000),
      allocations: [
        { rentPeriodId: PERIOD_ID, amountPaise: rupees(18_000) },
        { rentPeriodId: asRentPeriodId('t1_2026-04'), amountPaise: rupees(18_000) },
      ],
    });
    const html = formatPeriodInvoiceHtml(
      row({ paidPaise: rupees(18_000), pendingPaise: ZERO, status: 'paid' }),
      [lumpSum],
      META,
    );
    expect(html).toContain('₹18,000');
    expect(html).not.toContain('₹36,000');
  });

  it('shows pending only when greater than zero', () => {
    const paid = formatPeriodInvoiceHtml(row({ paidPaise: rupees(18_000), pendingPaise: ZERO, status: 'paid' }), [payment()], META);
    expect(paid).not.toContain('Pending');

    const pending = formatPeriodInvoiceHtml(row({ paidPaise: ZERO, pendingPaise: rupees(18_000) }), [], META);
    expect(pending).toContain('Pending');
    expect(pending).toContain('₹18,000');
  });

  it('includes the unit label, owner name and property address when given', () => {
    const html = formatPeriodInvoiceHtml(row(), [], {
      tenantName: 'Rahul',
      unitLabel: 'Flat 2B',
      ownerName: 'Suresh Kumar',
      propertyAddress: '12 MG Road, Bengaluru',
    });
    expect(html).toContain('Unit Flat 2B');
    expect(html).toContain('Suresh Kumar');
    expect(html).toContain('12 MG Road, Bengaluru');
  });

  it('falls back to "Property owner" when no owner name is given', () => {
    const html = formatPeriodInvoiceHtml(row(), [], META);
    expect(html).toContain('Property owner');
  });

  it('escapes tenant-supplied text to avoid breaking the HTML', () => {
    const html = formatPeriodInvoiceHtml(row(), [], { tenantName: 'Rahul <script>alert(1)</script>' });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
