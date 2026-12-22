import { calendarDate as d, periodKey as k } from '../dates';
import { asTenancyId, asUnitId, asUserId } from '../ids';
import { paise } from '../money';
import {
  chargeLineItems,
  chargeTerms,
  changeChargeFrom,
  periodsToSync,
  splitByCurrent,
  stopChargeFrom,
  withCharges,
  type RecurringCharge,
} from '../rent/charges';
import { generateRentPeriods } from '../rent/periods';
import type { Tenancy } from '../types';

const maintenance: RecurringCharge = { id: 'm', label: 'Maintenance', amountPaise: paise(50_000), fromKey: k('2026-03') };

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
    proration: 'full-month',
    ...over,
  };
}

describe('generateRentPeriods with charges', () => {
  it('adds each month\'s charges as line items and to what is expected', () => {
    const water = { id: 'w', label: 'Water', amountPaise: paise(20_000), fromKey: k('2026-04'), toKey: k('2026-04') };
    const periods = generateRentPeriods(tenancy({ charges: [maintenance, water] }), d('2026-05-10'));
    expect(periods.map(p => [p.key, p.expectedPaise])).toEqual([
      ['2026-03', 850_000],
      ['2026-04', 870_000],
      ['2026-05', 850_000],
    ]);
    expect(periods[1]?.lineItems).toEqual([
      { label: 'Maintenance', amountPaise: 50_000, chargeId: 'm' },
      { label: 'Water', amountPaise: 20_000, chargeId: 'w' },
    ]);
  });

  it('adds none when water is in the rent — no charges on the tenancy', () => {
    const [p] = generateRentPeriods(tenancy(), d('2026-03-10'));
    expect(p?.lineItems).toEqual([]);
    expect(p?.expectedPaise).toBe(800_000);
  });
});

describe('changeChargeFrom', () => {
  it('ends the old amount the month before and starts the new one', () => {
    expect(changeChargeFrom([maintenance], 'm', k('2026-06'), paise(70_000), 'm2')).toEqual([
      { ...maintenance, toKey: '2026-05' },
      { id: 'm2', label: 'Maintenance', amountPaise: 70_000, fromKey: '2026-06' },
    ]);
  });

  it('corrects the amount in place from its first month', () => {
    expect(changeChargeFrom([maintenance], 'm', k('2026-03'), paise(45_000), 'm2')).toEqual([
      { ...maintenance, amountPaise: 45_000 },
    ]);
  });
});

describe('stopChargeFrom', () => {
  it('ends it the month before', () => {
    expect(stopChargeFrom([maintenance], 'm', k('2026-06'))).toEqual([{ ...maintenance, toKey: '2026-05' }]);
  });
  it('removes it when stopped from its first month', () => {
    expect(stopChargeFrom([maintenance], 'm', k('2026-03'))).toEqual([]);
  });
});

describe('withCharges / periodsToSync', () => {
  const [march, april] = generateRentPeriods(tenancy(), d('2026-04-10'));

  it('replaces charge line items and keeps others, such as a split bill share', () => {
    const withShare = { ...april!, lineItems: [{ label: 'Tanker', amountPaise: paise(10_000), expenseId: 'e1' }] };
    const next = withCharges(withShare, [maintenance]);
    expect(next.lineItems.map(li => li.label)).toEqual(['Maintenance', 'Tanker']);
    expect(next.expectedPaise).toBe(860_000);
  });

  it('returns only the periods that change', () => {
    const stopped = stopChargeFrom([maintenance], 'm', k('2026-04'));
    const charged = [march!, april!].map(p => withCharges(p, [maintenance]));
    const changed = periodsToSync(charged, stopped);
    expect(changed.map(p => [p.key, p.expectedPaise])).toEqual([['2026-04', 800_000]]);
    expect(periodsToSync(charged, [maintenance])).toEqual([]);
  });
});

describe('chargeLineItems', () => {
  it('only includes charges in force for the month', () => {
    expect(chargeLineItems([{ ...maintenance, toKey: k('2026-04') }], k('2026-05'))).toEqual([]);
  });
});

describe('chargeTerms / splitByCurrent', () => {
  it('describes open, ended and one-month charges', () => {
    expect(chargeTerms(maintenance)).toBe('₹500/month · from Mar 2026');
    expect(chargeTerms({ ...maintenance, toKey: k('2026-05') })).toBe('₹500/month · Mar 2026 – May 2026');
    expect(chargeTerms({ ...maintenance, toKey: k('2026-03') })).toBe('₹500 · March 2026 only');
  });

  it('separates charges that already ended', () => {
    const ended = { ...maintenance, id: 'old', toKey: k('2026-05') };
    const upcoming = { ...maintenance, id: 'next', fromKey: k('2027-01') };
    expect(splitByCurrent([maintenance, ended, upcoming], k('2026-12'))).toEqual({
      current: [maintenance, upcoming],
      past: [ended],
    });
  });
});
