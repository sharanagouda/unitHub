import { calendarDate as d, periodKey as k } from '../dates';
import { asPaymentId, asRentPeriodId, asTenancyId } from '../ids';
import { paise } from '../money';
import {
  dueMonthsFromLedger,
  formatRentRecordText,
  onTimeRecord,
  onTimeSummary,
  type DueMonth,
} from '../rent/onTime';
import type { Payment, PeriodLedgerRow } from '../types';

const RENT = paise(1_800_000);

function month(key: string, dueDate: string, payments: [string, number][] = []): DueMonth {
  return {
    key: k(key),
    dueDate: d(dueDate),
    expectedPaise: RENT,
    payments: payments.map(([paidOn, amount]) => ({ paidOn: d(paidOn), amountPaise: paise(amount) })),
  };
}

describe('onTimeRecord', () => {
  it('counts consecutive on-time months back from the latest', () => {
    const r = onTimeRecord(
      [
        month('2026-01', '2026-01-05', [['2026-01-10', 1_800_000]]), // late
        month('2026-02', '2026-02-05', [['2026-02-05', 1_800_000]]), // on the due date
        month('2026-03', '2026-03-05', [['2026-03-01', 1_800_000]]),
      ],
      d('2026-03-20'),
    );
    expect(r).toEqual({ streak: 2, onTime: 2, counted: 3 });
  });

  it('judges the day the payments first add up, not the first payment', () => {
    const r = onTimeRecord(
      [month('2026-03', '2026-03-05', [['2026-03-01', 1_000_000], ['2026-03-08', 800_000]])],
      d('2026-03-20'),
    );
    expect(r).toEqual({ streak: 0, onTime: 0, counted: 1 });
  });

  it('skips the open month that is not yet due, so it never breaks the streak', () => {
    const r = onTimeRecord(
      [month('2026-02', '2026-02-05', [['2026-02-01', 1_800_000]]), month('2026-03', '2026-03-05')],
      d('2026-03-04'),
    );
    expect(r).toEqual({ streak: 1, onTime: 1, counted: 1 });
  });

  it('counts an unpaid month as late once its due date has passed', () => {
    const r = onTimeRecord(
      [month('2026-02', '2026-02-05', [['2026-02-01', 1_800_000]]), month('2026-03', '2026-03-05')],
      d('2026-03-06'),
    );
    expect(r).toEqual({ streak: 0, onTime: 1, counted: 2 });
  });

  it('counts a month paid early before its due date arrives', () => {
    const r = onTimeRecord([month('2026-03', '2026-03-05', [['2026-02-28', 1_800_000]])], d('2026-03-01'));
    expect(r).toEqual({ streak: 1, onTime: 1, counted: 1 });
  });

  it('ignores months with nothing to pay', () => {
    const free = { ...month('2026-03', '2026-03-05'), expectedPaise: paise(0) };
    expect(onTimeRecord([free], d('2026-04-01')).counted).toBe(0);
  });
});

describe('dueMonthsFromLedger', () => {
  it('uses each payment\'s allocation to the period and leaves out voided payments', () => {
    const periodId = asRentPeriodId('t1_2026-03');
    const row: PeriodLedgerRow = {
      period: {
        id: periodId,
        tenancyId: asTenancyId('t1'),
        key: k('2026-03'),
        from: d('2026-03-01'),
        to: d('2026-03-31'),
        dueDate: d('2026-03-05'),
        rentPaise: RENT,
        lineItems: [],
        expectedPaise: RENT,
      },
      paidPaise: RENT,
      pendingPaise: paise(0),
      status: 'paid',
    };
    const pay = (id: string, amount: number, alloc: number, voided = false): Payment => ({
      id: asPaymentId(id),
      tenancyId: asTenancyId('t1'),
      amountPaise: paise(amount),
      paidOn: d('2026-03-04'),
      method: 'upi',
      allocations: [{ rentPeriodId: periodId, amountPaise: paise(alloc) }],
      ...(voided ? { voided: true } : {}),
    });
    const [m] = dueMonthsFromLedger([row], [pay('a', 2_000_000, 1_800_000), pay('b', 500_000, 500_000, true)]);
    expect(m?.payments).toEqual([{ paidOn: '2026-03-04', amountPaise: 1_800_000 }]);
  });
});

describe('onTimeSummary', () => {
  it('is undefined before any month counts', () => {
    expect(onTimeSummary({ streak: 0, onTime: 0, counted: 0 })).toBeUndefined();
  });
  it('mentions the streak only from two months', () => {
    expect(onTimeSummary({ streak: 1, onTime: 1, counted: 1 })).toBe('1 of 1 month paid on time');
    expect(onTimeSummary({ streak: 5, onTime: 11, counted: 12 })).toBe('11 of 12 months paid on time · 5 in a row');
  });
});

describe('formatRentRecordText', () => {
  it('names the tenant, period, landlord and record, and says who recorded it', () => {
    const text = formatRentRecordText({
      tenantName: 'Rahul Sharma',
      ownerName: 'Anil',
      moveInDate: d('2026-03-12'),
      rentPaise: RENT,
      record: { streak: 5, onTime: 8, counted: 9 },
      generatedOn: d('2026-12-22'),
    });
    expect(text).toContain('Rent record: Rahul Sharma');
    expect(text).toContain('since 12 Mar 2026, landlord Anil');
    expect(text).toContain('Monthly rent: ₹18,000');
    expect(text).toContain('Paid on time: 8 of 9 months');
    expect(text).toContain('Current streak: 5 months in a row');
    expect(text).toContain('recorded by the landlord');
  });
});
