// DECISIONS #30: UPI pay, yearly statement, note reminder times, the
// widget's month summary and rent reviews.
import { calendarDate as d, periodKey as k, type CalendarDate } from '../dates';
import { asPaymentId, asRentPeriodId, asTenancyId, asUnitId, asUserId } from '../ids';
import { paise } from '../money';
import { isValidUpiId, sanitizeUpiId, upiPayUrl } from '../upi';
import {
  financialYearLabel,
  financialYearOf,
  financialYearsWithRent,
  formatYearlyStatementHtml,
} from '../export/yearlyStatement';
import { pickedDayTime, presetTime, reminderBody } from '../reminderTimes';
import { ownerMonthSummary, tenantOwed } from '../rent/monthSummary';
import { rentReviewsDue } from '../rent/agreements';
import { computeLedger } from '../rent/ledger';
import { withGeneratedPeriods } from '../rent/reminders';
import type { Payment, Tenancy } from '../types';

function tenancy(over: Partial<Tenancy> & { agreementEndDate?: CalendarDate } = {}): Tenancy & { agreementEndDate?: CalendarDate } {
  return {
    id: asTenancyId('t1'),
    ownerId: asUserId('o1'),
    unitId: asUnitId('u1'),
    tenantUserId: null,
    tenantName: 'Rahul Sharma',
    tenantPhone: '+919876543210',
    moveInDate: d('2025-03-01'),
    moveOutDate: null,
    status: 'active',
    rentRevisions: [{ effectiveFrom: d('2025-03-01'), rentPaise: paise(1_800_000) }],
    dueDay: 5,
    depositPaise: paise(0),
    cycle: 'calendar-month',
    proration: 'full-month',
    ...over,
  };
}

function payment(periodKey: string, amount = 1_800_000, tenancyId = 't1'): Payment {
  return {
    id: asPaymentId(`p_${tenancyId}_${periodKey}`),
    tenancyId: asTenancyId(tenancyId),
    amountPaise: paise(amount),
    paidOn: d(`${periodKey}-03`),
    method: 'upi',
    allocations: [{ rentPeriodId: asRentPeriodId(`${tenancyId}_${periodKey}`), amountPaise: paise(amount) }],
  };
}

describe('UPI', () => {
  it('accepts name@bank IDs and rejects the rest', () => {
    expect(isValidUpiId('ravi.kumar@okhdfcbank')).toBe(true);
    expect(isValidUpiId('9876543210@ybl')).toBe(true);
    expect(isValidUpiId('ravi')).toBe(false);
    expect(isValidUpiId('ravi@')).toBe(false);
    expect(isValidUpiId('a b@ybl')).toBe(false);
    expect(sanitizeUpiId(' Ravi.Kumar @OKHDFCBANK ')).toBe('ravi.kumar@okhdfcbank');
  });

  it('builds a upi://pay link with payee, rupees and a note', () => {
    expect(upiPayUrl({ upiId: 'ravi@ybl', payeeName: 'Ravi K', amountPaise: paise(1_800_050), note: 'Rent December 2026' })).toBe(
      'upi://pay?pa=ravi%40ybl&pn=Ravi%20K&am=18000.50&cu=INR&tn=Rent%20December%202026',
    );
    expect(upiPayUrl({ upiId: 'ravi@ybl', amountPaise: paise(100), note: 'x' })).not.toContain('pn=');
  });
});

describe('yearly rent statement', () => {
  it('splits financial years at April', () => {
    expect(financialYearOf(k('2025-03'))).toBe(2024);
    expect(financialYearOf(k('2025-04'))).toBe(2025);
    expect(financialYearOf(d('2026-01-15'))).toBe(2025);
    expect(financialYearLabel(2025)).toBe('FY 2025-26');
    expect(financialYearLabel(2099)).toBe('FY 2099-00');
  });

  const t = tenancy();
  const payments = [payment('2025-03'), payment('2025-04'), payment('2025-05', 900_000)];
  const rows = computeLedger(withGeneratedPeriods(t, [], d('2025-06-20')), payments).rows;

  it('offers years with rent paid, newest first', () => {
    expect(financialYearsWithRent(rows)).toEqual([2025, 2024]);
  });

  it('lists the year’s months, the total paid, what is pending, and the landlord’s PAN', () => {
    const html = formatYearlyStatementHtml(rows, payments, 2025, {
      tenantName: 'Rahul Sharma',
      ownerName: 'P Saraswathamma',
      ownerPan: 'ABCDE1234F',
      propertyAddress: 'Sainagar road, Bengaluru',
      generatedOn: d('2025-06-20'),
    });
    expect(html).toContain('RENT STATEMENT &nbsp; FY 2025-26');
    expect(html).toContain('April 2025');
    expect(html).toContain('June 2025');
    expect(html).not.toContain('March 2025');
    expect(html).toContain('Rs.27000'); // 18,000 + 9,000
    expect(html).toContain('Pending: Rs.27000'); // 9,000 of May + 18,000 of June
    expect(html).toContain('PAN: ABCDE1234F');
    expect(html).toContain('Rahul Sharma');
  });
});

describe('note reminder times', () => {
  // Wednesday 24 Dec 2026, 3 pm local.
  const wed = new Date(2026, 11, 24, 15, 0);

  it('rings at 9 AM tomorrow, on Saturday, or next Monday', () => {
    expect(presetTime('tomorrow', wed)).toEqual(new Date(2026, 11, 25, 9, 0));
    expect(presetTime('weekend', wed)).toEqual(new Date(2026, 11, 26, 9, 0));
    expect(presetTime('nextWeek', wed)).toEqual(new Date(2026, 11, 28, 9, 0));
    // On a Saturday, "this weekend" is next Saturday, not today.
    expect(presetTime('weekend', new Date(2026, 11, 26, 8, 0))).toEqual(new Date(2027, 0, 2, 9, 0));
  });

  it('accepts a picked day only in the future', () => {
    expect(pickedDayTime('2026-12-31', wed)).toEqual(new Date(2026, 11, 31, 9, 0));
    expect(pickedDayTime('2026-12-24', wed)).toBeNull();
  });

  it('uses the first line, else the first checklist row', () => {
    expect(reminderBody('  Gas booking\nCall agency', [])).toBe('Gas booking');
    expect(reminderBody('', [{ text: ' ' }, { text: 'Milk' }])).toBe('Milk');
  });
});

describe('ownerMonthSummary', () => {
  it('adds up the month being collected across active tenancies', () => {
    const a = tenancy({ moveInDate: d('2026-10-01'), rentRevisions: [{ effectiveFrom: d('2026-10-01'), rentPaise: paise(1_800_000) }] });
    const b = tenancy({ id: asTenancyId('t2'), moveInDate: d('2026-10-01'), rentRevisions: [{ effectiveFrom: d('2026-10-01'), rentPaise: paise(1_000_000) }] });
    const ended = tenancy({ id: asTenancyId('t3'), status: 'ended', moveOutDate: d('2026-11-30') });
    const s = ownerMonthSummary([a, b, ended], [], [payment('2026-11'), payment('2026-12', 1_800_000)], d('2026-12-20'), 'arrears');
    expect(s.monthKey).toBe('2026-11');
    expect(s.expectedPaise).toBe(2_800_000);
    expect(s.paidPaise).toBe(1_800_000);
    expect(s.pendingTenants).toBe(1);
  });
});

describe('tenantOwed', () => {
  it('adds every month fallen due, using the collection setting’s due dates', () => {
    const t = tenancy({ moveInDate: d('2026-09-01'), rentRevisions: [{ effectiveFrom: d('2026-09-01'), rentPaise: paise(1_800_000) }] });
    // Arrears: September is due 5 Oct, October 5 Nov, November 5 Dec. December isn't collected yet.
    const owed = tenantOwed(t, [], [payment('2026-09', 1_200_000)], d('2026-12-25'), 'arrears');
    expect(owed).toEqual({ amountPaise: 4_200_000, oldestKey: '2026-09', oldestDueDate: '2026-10-05', latestKey: '2026-11' });
    // On 3 Dec November isn't due yet (5 Dec).
    expect(tenantOwed(t, [], [payment('2026-09', 1_200_000)], d('2026-12-03'), 'arrears')?.amountPaise).toBe(2_400_000);
    expect(tenantOwed(t, [], [], d('2026-09-02'), 'advance')).toBeUndefined();
  });
});

describe('rentReviewsDue', () => {
  const today = d('2026-12-24');

  it('flags rent unchanged for 11 months, oldest first', () => {
    const old = tenancy({ rentRevisions: [{ effectiveFrom: d('2025-03-01'), rentPaise: paise(1) }] });
    const raised = tenancy({
      id: asTenancyId('t2'),
      rentRevisions: [
        { effectiveFrom: d('2025-03-01'), rentPaise: paise(1) },
        { effectiveFrom: d('2026-03-01'), rentPaise: paise(2) },
      ],
    });
    const recent = tenancy({ id: asTenancyId('t3'), rentRevisions: [{ effectiveFrom: d('2026-01-24'), rentPaise: paise(1) }] });
    expect(rentReviewsDue([recent, raised, old], today).map(r => r.tenancyId)).toEqual(['t1', 't3']);
  });

  it('skips ended tenancies, agreements being renewed, and snoozed ones', () => {
    const ended = tenancy({ status: 'ended' });
    const renewing = tenancy({ id: asTenancyId('t2'), agreementEndDate: d('2027-01-10') });
    const snoozed = tenancy({ id: asTenancyId('t3') });
    expect(rentReviewsDue([ended, renewing, snoozed], today, { t3: '2027-03-24' })).toEqual([]);
    expect(rentReviewsDue([snoozed], today, { t3: '2026-12-01' })).toHaveLength(1);
  });
});
