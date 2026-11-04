import { activeTenancyForUnit, isUnitOccupied } from '../occupancy';
import { calendarDate } from '../dates';
import { rupees } from '../money';
import { asTenancyId, asUnitId, asUserId } from '../ids';
import type { Tenancy } from '../types';

const d = (s: string) => calendarDate(s);

function tenancy(over: Partial<Tenancy> = {}): Tenancy {
  return {
    id: asTenancyId('t1'),
    ownerId: asUserId('owner1'),
    unitId: asUnitId('unit1'),
    tenantUserId: null,
    tenantName: 'Rahul',
    tenantPhone: '+919876543210',
    moveInDate: d('2026-03-12'),
    moveOutDate: null,
    status: 'active',
    rentRevisions: [{ effectiveFrom: d('2026-03-12'), rentPaise: rupees(18000) }],
    dueDay: 5,
    depositPaise: rupees(60000),
    cycle: 'calendar-month',
    proration: 'full-month',
    ...over,
  };
}

describe('isUnitOccupied', () => {
  it('is false when no tenancy references the unit', () => {
    expect(isUnitOccupied(asUnitId('unit1'), [])).toBe(false);
  });

  it('is true when an active tenancy references the unit', () => {
    const t = tenancy({ unitId: asUnitId('unit1'), status: 'active' });
    expect(isUnitOccupied(asUnitId('unit1'), [t])).toBe(true);
  });

  it('is false when only an ENDED tenancy references the unit — a move-out frees it', () => {
    const t = tenancy({ unitId: asUnitId('unit1'), status: 'ended' });
    expect(isUnitOccupied(asUnitId('unit1'), [t])).toBe(false);
  });

  it('ignores tenancies on other units', () => {
    const t = tenancy({ unitId: asUnitId('unit2'), status: 'active' });
    expect(isUnitOccupied(asUnitId('unit1'), [t])).toBe(false);
  });
});

describe('activeTenancyForUnit', () => {
  it('returns undefined when no tenancy references the unit', () => {
    expect(activeTenancyForUnit(asUnitId('unit1'), [])).toBeUndefined();
  });

  it('returns the active tenancy on that unit', () => {
    const t = tenancy({ id: asTenancyId('t1'), unitId: asUnitId('unit1'), status: 'active' });
    expect(activeTenancyForUnit(asUnitId('unit1'), [t])).toBe(t);
  });

  it('returns undefined for a unit whose only tenancy has ended', () => {
    const t = tenancy({ unitId: asUnitId('unit1'), status: 'ended' });
    expect(activeTenancyForUnit(asUnitId('unit1'), [t])).toBeUndefined();
  });
});
