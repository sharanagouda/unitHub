import { calendarDate as d, periodKey as k } from '../dates';
import { asTenancyId, asUnitId, asUserId } from '../ids';
import { paise } from '../money';
import { generateRentPeriods } from '../rent/periods';
import {
  chargesSummary,
  planBillSplit,
  shareLabel,
  splitEvenly,
  splitMonthOptions,
  withoutLineItem,
} from '../rent/splitBill';
import type { Tenancy } from '../types';

function tenancy(id: string, over: Partial<Tenancy> = {}): Tenancy {
  return {
    id: asTenancyId(id),
    ownerId: asUserId('o1'),
    unitId: asUnitId(`u_${id}`),
    tenantUserId: null,
    tenantName: id,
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

describe('splitEvenly', () => {
  it('always adds up to the total, extra paise to the first shares', () => {
    expect(splitEvenly(paise(300_000), 6)).toEqual(Array(6).fill(50_000));
    expect(splitEvenly(paise(100_000), 3)).toEqual([33_334, 33_333, 33_333]);
  });
  it('is empty with nobody to split with', () => {
    expect(splitEvenly(paise(100), 0)).toEqual([]);
  });
});

describe('shareLabel', () => {
  it('shows one amount when even, both when not', () => {
    expect(shareLabel(splitEvenly(paise(300_000), 6))).toBe('₹500 each');
    expect(shareLabel(splitEvenly(paise(100_000), 3))).toBe('₹333.34 or ₹333.33 each');
  });
});

describe('splitMonthOptions', () => {
  it('offers the month being collected first, then the other of this and last month', () => {
    expect(splitMonthOptions(d('2026-12-22'), 'arrears')).toEqual(['2026-11', '2026-12']);
    expect(splitMonthOptions(d('2026-12-22'), 'advance')).toEqual(['2026-12', '2026-11']);
  });
});

describe('planBillSplit', () => {
  const today = d('2026-12-22');

  it('adds each share as a linked line item, creating periods never written', () => {
    const a = tenancy('a');
    const b = tenancy('b');
    const stored = generateRentPeriods(a, today); // a's periods exist, b's don't
    const plan = planBillSplit({
      tenancies: [b, a],
      periods: stored,
      monthKey: k('2026-12'),
      label: 'Tanker cleaning',
      totalPaise: paise(100_001),
      expenseId: 'e1',
      today,
    });
    expect(plan.map(p => [p.tenancyId, p.isNew, p.sharePaise])).toEqual([
      ['a', false, 50_001],
      ['b', true, 50_000],
    ]);
    expect(plan[0]?.period.lineItems).toEqual([{ label: 'Tanker cleaning', amountPaise: 50_001, expenseId: 'e1' }]);
    expect(plan[0]?.period.expectedPaise).toBe(1_850_001);
  });

  it('leaves out tenancies that do not cover the month', () => {
    const plan = planBillSplit({
      tenancies: [tenancy('a'), tenancy('late', { moveInDate: d('2026-12-15') }), tenancy('gone', { status: 'ended', moveOutDate: d('2026-10-31') })],
      periods: [],
      monthKey: k('2026-11'),
      label: 'Tanker cleaning',
      totalPaise: paise(100_000),
      expenseId: 'e1',
      today,
    });
    expect(plan.map(p => p.tenancyId)).toEqual(['a']);
    expect(plan[0]?.sharePaise).toBe(100_000);
  });

  it('keeps line items already on the period', () => {
    const t = tenancy('a');
    const [first] = generateRentPeriods(t, d('2026-10-31'));
    const withWater = { ...first!, lineItems: [{ label: 'Water', amountPaise: paise(20_000) }] };
    const [entry] = planBillSplit({
      tenancies: [t],
      periods: [withWater],
      monthKey: k('2026-10'),
      label: 'Tanker',
      totalPaise: paise(50_000),
      expenseId: 'e1',
      today,
    });
    expect(entry?.period.lineItems.map(li => li.label)).toEqual(['Water', 'Tanker']);
    expect(entry?.period.expectedPaise).toBe(1_870_000);
  });
});

describe('withoutLineItem / chargesSummary', () => {
  it('removes a charge and recomputes what is expected', () => {
    const [p] = generateRentPeriods(tenancy('a'), d('2026-10-31'));
    const charged = { ...p!, lineItems: [{ label: 'Tanker', amountPaise: paise(50_000) }], expectedPaise: paise(1_850_000) };
    expect(chargesSummary(charged)).toBe('Rent ₹18,000 + Tanker ₹500');
    const removed = withoutLineItem(charged, 0);
    expect(removed.expectedPaise).toBe(1_800_000);
    expect(chargesSummary(removed)).toBeUndefined();
  });
});
