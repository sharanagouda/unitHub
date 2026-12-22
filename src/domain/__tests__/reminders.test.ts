import { calendarDate as d, periodKey as k } from '../dates';
import { asPaymentId, asRentPeriodId, asTenancyId, asUnitId, asUserId } from '../ids';
import { paise } from '../money';
import { dueLabel, rentDueSoon, rentReminderText, withGeneratedPeriods, type RentDue } from '../rent/reminders';
import type { Payment, Tenancy } from '../types';

function tenancy(over: Partial<Tenancy> = {}): Tenancy {
  return {
    id: asTenancyId('t1'),
    ownerId: asUserId('o1'),
    unitId: asUnitId('u1'),
    tenantUserId: null,
    tenantName: 'Rahul Sharma',
    tenantPhone: '+919876543210',
    moveInDate: d('2026-10-01'),
    moveOutDate: null,
    status: 'active',
    rentRevisions: [{ effectiveFrom: d('2026-10-01'), rentPaise: paise(1_800_000) }],
    dueDay: 5,
    depositPaise: paise(0),
    cycle: 'calendar-month',
    proration: 'full-month',
    ...over,
  };
}

function payment(periodKey: string, amount = 1_800_000): Payment {
  return {
    id: asPaymentId(`p_${periodKey}`),
    tenancyId: asTenancyId('t1'),
    amountPaise: paise(amount),
    paidOn: d(`${periodKey}-03`),
    method: 'upi',
    allocations: [{ rentPeriodId: asRentPeriodId(`t1_${periodKey}`), amountPaise: paise(amount) }],
  };
}

describe('withGeneratedPeriods', () => {
  it('fills months that were never written, keeping stored ones', () => {
    const t = tenancy();
    const stored = withGeneratedPeriods(t, [], d('2026-10-20')).map(p => ({ ...p, lineItems: [{ label: 'x', amountPaise: paise(1) }] }));
    const merged = withGeneratedPeriods(t, stored, d('2026-12-20'));
    expect(merged.map(p => p.key).sort()).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(merged.find(p => p.key === '2026-10')?.lineItems).toHaveLength(1);
  });
});

describe('rentDueSoon', () => {
  it('lists overdue and soon-due rent, most overdue first, under advance collection', () => {
    const late = tenancy();
    const soon = tenancy({ id: asTenancyId('t2'), dueDay: 25 });
    const due = rentDueSoon([soon, late], [], [payment('2026-10'), payment('2026-11')], d('2026-12-20'), 'advance');
    // t2 has paid nothing: Oct (due 25 Oct) is 56 days late, and Dec (due 25 Dec) is within the week.
    expect(due.map(x => x.tenancyId)).toEqual(['t2', 't1']);
    expect(due[0]).toMatchObject({ months: 3, oldestKey: k('2026-10'), daysLate: 56, pendingPaise: 5_400_000 });
    expect(due[1]).toMatchObject({ months: 1, oldestKey: k('2026-12'), daysLate: 15, pendingPaise: 1_800_000 });
  });

  it('shifts due dates a month under arrears', () => {
    const due = rentDueSoon([tenancy()], [], [payment('2026-10')], d('2026-12-02'), 'arrears');
    // November is collected in December, due 5 Dec: within the week.
    expect(due[0]).toMatchObject({ oldestKey: k('2026-11'), daysLate: -3 });
  });

  it('leaves out tenancies that are paid up, ended, or not due within the window', () => {
    const paid = tenancy();
    const ended = tenancy({ id: asTenancyId('t3'), status: 'ended', moveOutDate: d('2026-11-30') });
    const payments = ['2026-10', '2026-11', '2026-12'].map(m => payment(m));
    expect(rentDueSoon([paid, ended], [], payments, d('2026-12-20'), 'advance')).toEqual([]);
    expect(rentDueSoon([tenancy({ dueDay: 28 })], [], payments.slice(0, 2), d('2026-12-01'), 'advance')).toEqual([]);
  });
});

describe('dueLabel', () => {
  it('reads naturally', () => {
    expect(dueLabel(1)).toBe('Overdue 1 day');
    expect(dueLabel(12)).toBe('Overdue 12 days');
    expect(dueLabel(0)).toBe('Due today');
    expect(dueLabel(-3)).toBe('Due in 3 days');
  });
});

describe('rentReminderText', () => {
  const base: RentDue = {
    tenancyId: asTenancyId('t1'),
    pendingPaise: paise(1_800_000),
    months: 1,
    oldestKey: k('2026-11'),
    oldestDueDate: d('2026-12-05'),
    daysLate: 3,
  };

  it('greets by first name and says what was due when', () => {
    expect(rentReminderText({ tenantName: 'Rahul Sharma', due: base, ownerName: 'Anil' })).toBe(
      'Hi Rahul, a friendly reminder that your rent of ₹18,000 for November 2026 was due on 5 Dec 2026. Thank you!\n- Anil',
    );
  });

  it('covers several months and upcoming dates', () => {
    const text = rentReminderText({ tenantName: 'Rahul', due: { ...base, months: 2, daysLate: -2 } });
    expect(text).toContain('for 2 months (from November 2026) is due on 5 Dec 2026');
    expect(text).not.toContain('\n-');
  });
});
