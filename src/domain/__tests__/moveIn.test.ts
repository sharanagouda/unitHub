import { calendarDate as d, periodKey as k } from '../dates';
import { asPaymentId, asRentPeriodId, asTenancyId, asUnitId, asUserId } from '../ids';
import { paise } from '../money';
import { planMoveInChange } from '../rent/moveIn';
import { generateRentPeriods } from '../rent/periods';
import type { Payment, Tenancy } from '../types';

function tenancy(over: Partial<Tenancy> = {}): Tenancy {
  return {
    id: asTenancyId('t1'),
    ownerId: asUserId('o1'),
    unitId: asUnitId('u1'),
    tenantUserId: null,
    tenantName: 'Rahul',
    tenantPhone: '+919876543210',
    moveInDate: d('2026-03-01'),
    moveOutDate: null,
    status: 'active',
    rentRevisions: [{ effectiveFrom: d('2026-03-01'), rentPaise: paise(800_000) }],
    dueDay: 5,
    depositPaise: paise(0),
    cycle: 'calendar-month',
    proration: 'prorated',
    charges: [{ id: 'm', label: 'Maintenance', amountPaise: paise(50_000), fromKey: k('2026-03') }],
    ...over,
  };
}

const TODAY = d('2026-06-15');
const pay = (periodId: string, voided = false): Payment => ({
  id: asPaymentId(`p_${periodId}`),
  tenancyId: asTenancyId('t1'),
  amountPaise: paise(850_000),
  paidOn: d('2026-03-03'),
  method: 'upi',
  allocations: [{ rentPeriodId: asRentPeriodId(periodId), amountPaise: paise(850_000) }],
  ...(voided ? { voided: true } : {}),
});

describe('planMoveInChange', () => {
  const t = tenancy();
  const stored = generateRentPeriods(t, TODAY); // Mar–Jun 2026

  it('later: removes the unpaid month before it, prorates the new first month, moves rent and charges', () => {
    const plan = planMoveInChange(t, stored, [], d('2026-04-16'), TODAY);
    if (!plan.ok) throw new Error(plan.reason);
    expect(plan.deletes.map(p => p.key)).toEqual(['2026-03']);
    expect(plan.tenancy.rentRevisions[0]?.effectiveFrom).toBe('2026-04-16');
    expect(plan.tenancy.charges[0]?.fromKey).toBe('2026-04');
    const april = plan.updates.find(p => p.key === '2026-04');
    expect(april?.from).toBe('2026-04-16');
    expect(april?.rentPaise).toBe(400_000); // 15 of 30 days
    expect(april?.expectedPaise).toBe(450_000);
    expect(plan.updates.map(p => p.key)).toEqual(['2026-04']); // May, June untouched
  });

  it('earlier: the old first month stays, nothing is removed; earlier months are left to the Ledger', () => {
    const late = tenancy({ moveInDate: d('2026-03-16'), rentRevisions: [{ effectiveFrom: d('2026-03-16'), rentPaise: paise(800_000) }] });
    const plan = planMoveInChange(late, generateRentPeriods(late, TODAY), [], d('2026-02-01'), TODAY);
    if (!plan.ok) throw new Error(plan.reason);
    expect(plan.deletes).toEqual([]);
    expect(plan.tenancy.charges[0]?.fromKey).toBe('2026-02');
    const march = plan.updates.find(p => p.key === '2026-03');
    expect(march?.from).toBe('2026-03-01');
    expect(march?.rentPaise).toBe(800_000); // now a full month
  });

  it('refuses when a month that would go has a payment on it, but not a voided one', () => {
    const refused = planMoveInChange(t, stored, [pay('t1_2026-03')], d('2026-04-16'), TODAY);
    expect(refused).toEqual({ ok: false, reason: expect.stringContaining('March 2026 already has a payment') });
    expect(planMoveInChange(t, stored, [pay('t1_2026-03', true)], d('2026-04-16'), TODAY).ok).toBe(true);
  });

  it('refuses when a month that would go carries a split bill share', () => {
    const withSplit = stored.map(p =>
      p.key === '2026-03' ? { ...p, lineItems: [...p.lineItems, { label: 'Tanker', amountPaise: paise(10_000), expenseId: 'e1' }] } : p,
    );
    expect(planMoveInChange(t, withSplit, [], d('2026-04-16'), TODAY).ok).toBe(false);
  });

  it('refuses a date on or after a later rent change, or after move-out', () => {
    const raised = tenancy({
      rentRevisions: [
        { effectiveFrom: d('2026-03-01'), rentPaise: paise(800_000) },
        { effectiveFrom: d('2026-05-01'), rentPaise: paise(900_000) },
      ],
    });
    expect(planMoveInChange(raised, [], [], d('2026-05-01'), TODAY)).toEqual({
      ok: false,
      reason: expect.stringContaining('The rent changed on 1 May 2026'),
    });
    const ended = tenancy({ status: 'ended', moveOutDate: d('2026-04-30') });
    expect(planMoveInChange(ended, [], [], d('2026-05-02'), TODAY).ok).toBe(false);
  });
});
