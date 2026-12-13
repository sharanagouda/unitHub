import { calendarDate } from '@domain/dates';
import { buildRentReport, completePeriods } from '@domain/export/rentReport';
import { asPaymentId, asRentPeriodId, asTenancyId, asUnitId, asUserId } from '@domain/ids';
import { rupees } from '@domain/money';
import type { Payment, Tenancy } from '@domain/types';
import { generateRentPeriods } from '@domain/rent/periods';

const d = calendarDate;

function tenancy(over: Partial<Tenancy> = {}): Tenancy {
  return {
    id: asTenancyId('t1'),
    ownerId: asUserId('owner1'),
    unitId: asUnitId('u1'),
    tenantUserId: null,
    tenantName: 'Rahul',
    tenantPhone: '+919876543210',
    moveInDate: d('2026-09-01'),
    moveOutDate: null,
    status: 'active',
    rentRevisions: [{ effectiveFrom: d('2026-09-01'), rentPaise: rupees(18_000) }],
    dueDay: 5,
    depositPaise: rupees(50_000),
    cycle: 'calendar-month',
    proration: 'full-month',
    ...over,
  };
}

function payment(over: Partial<Payment>): Payment {
  return {
    id: asPaymentId('p1'),
    tenancyId: asTenancyId('t1'),
    amountPaise: rupees(18_000),
    paidOn: d('2026-10-03'),
    method: 'upi',
    allocations: [],
    ...over,
  };
}

const rahul = tenancy();
const priya = tenancy({
  id: asTenancyId('t2'),
  unitId: asUnitId('u2'),
  tenantName: 'Priya',
  tenantPhone: '+919000000002',
  moveInDate: d('2026-01-01'),
  moveOutDate: d('2026-06-30'),
  status: 'ended',
});

const base = {
  from: d('2026-10-01'),
  to: d('2026-11-30'),
  today: d('2026-12-13'),
  tenancies: [rahul, priya],
  units: [
    { id: 'u1', label: '101', propertyId: 'prop1' },
    { id: 'u2', label: '102', propertyId: 'prop1' },
  ],
  properties: [{ id: 'prop1', name: 'Shanti Residency' }],
  // Nothing stored yet — completePeriods must fill the months in.
  periods: [],
  payments: [
    // Sep rent paid in Oct (counts as received in range, for a month outside it).
    payment({ id: asPaymentId('sep'), paidOn: d('2026-10-03'), allocations: [{ rentPeriodId: asRentPeriodId('t1_2026-09'), amountPaise: rupees(18_000) }] }),
    // Oct rent, part paid in Nov.
    payment({ id: asPaymentId('oct'), paidOn: d('2026-11-04'), amountPaise: rupees(10_000), method: 'cash', allocations: [{ rentPeriodId: asRentPeriodId('t1_2026-10'), amountPaise: rupees(10_000) }] }),
    // Voided — must be ignored everywhere.
    payment({ id: asPaymentId('void'), paidOn: d('2026-11-10'), voided: true, allocations: [{ rentPeriodId: asRentPeriodId('t1_2026-11'), amountPaise: rupees(18_000) }] }),
    // Outside the range.
    payment({ id: asPaymentId('dec'), paidOn: d('2026-12-02'), allocations: [{ rentPeriodId: asRentPeriodId('t1_2026-11'), amountPaise: rupees(18_000) }] }),
  ],
};

const sheet = (name: string) => buildRentReport(base).find(s => s.name === name)!;

describe('completePeriods', () => {
  it('adds months not yet stored, keeping stored ones', () => {
    const stored = generateRentPeriods(rahul, d('2026-09-30'));
    const all = completePeriods([rahul], stored, d('2026-12-13'));
    expect(all.map(p => p.key).sort()).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(all[0]).toBe(stored[0]);
  });
});

describe('buildRentReport', () => {
  it('produces Summary, Rent by month, Payments and Tenants sheets', () => {
    expect(buildRentReport(base).map(s => s.name)).toEqual(['Summary', 'Rent by month', 'Payments', 'Tenants']);
  });

  it('lists each tenant month overlapping the range, with paid/pending towards it, plus a total row', () => {
    const rows = sheet('Rent by month').rows;
    expect(rows[0]?.[0]).toBe('Tenant');
    const body = rows.slice(1, -1);
    // Only Rahul's Oct and Nov — Priya moved out before the range.
    expect(body.map(r => [r[0], r[3], r[4], r[10], r[11], r[12], r[13]])).toEqual([
      ['Rahul', '101', 'October 2026', 18000, 10000, 8000, 'Partial'],
      ['Rahul', '101', 'November 2026', 18000, 18000, 0, 'Paid'],
    ]);
    expect(rows.at(-1)?.slice(10, 13)).toEqual([36000, 28000, 8000]);
  });

  it('lists non-voided payments received between the dates, with the months they cover', () => {
    const rows = sheet('Payments').rows;
    const body = rows.slice(1, -1);
    expect(body.map(r => [r[0], r[1], r[5], r[6], r[7]])).toEqual([
      ['3 Oct 2026', 'Rahul', 18000, 'UPI', 'September 2026'],
      ['4 Nov 2026', 'Rahul', 10000, 'Cash', 'October 2026'],
    ]);
    expect(rows.at(-1)?.[5]).toBe(28000);
  });

  it('includes only tenants who lived there during the range', () => {
    const body = sheet('Tenants').rows.slice(1);
    expect(body).toHaveLength(1);
    expect(body[0]?.slice(0, 9)).toEqual(['Rahul', '+919876543210', 'Shanti Residency', '101', '1 Sep 2026', '', 'Active', 18000, 50000]);
    expect(body[0]?.slice(9)).toEqual([36000, 28000, 8000]);
  });

  it('summarises the range', () => {
    const rows = sheet('Summary').rows;
    const value = (label: string) => rows.find(r => r[0] === label)?.[1];
    expect(value('From')).toBe('1 Oct 2026');
    expect(value('To')).toBe('30 Nov 2026');
    expect(value('Expected rent (Rs)')).toBe(36000);
    expect(value('Paid towards those months (Rs)')).toBe(28000);
    expect(value('Pending (Rs)')).toBe(8000);
    expect(value('Payments received in this period (Rs)')).toBe(28000);
  });
});
