import type { UnitId } from './ids';
import type { Tenancy } from './types';

/**
 * A unit is occupied iff an *active* tenancy points at it — an ended
 * tenancy referencing this exact unitId still reads as vacant, so a
 * move-out frees the unit. Implements PRD Rule 1 (one active tenancy per
 * unit) client-side; PG-style multi-occupant rooms stay the open conflict
 * in docs/DECISIONS.md #13.
 *
 * Fed from whatever tenanciesByOwner(ownerId) the caller already has —
 * same "derive, don't cache" precedent as computeLedger and the meter
 * shared/separate check (DECISIONS.md #12). No new query, no race-condition
 * handling needed (single-owner, low-concurrency app; a client-side check
 * over already-fetched data is enough — no rules/transaction enforcement).
 */
export function isUnitOccupied(
  unitId: UnitId,
  tenancies: readonly Pick<Tenancy, 'unitId' | 'status'>[],
): boolean {
  return tenancies.some(t => t.unitId === unitId && t.status === 'active');
}

export function activeTenancyForUnit<T extends Pick<Tenancy, 'unitId' | 'status'>>(
  unitId: UnitId,
  tenancies: readonly T[],
): T | undefined {
  return tenancies.find(t => t.unitId === unitId && t.status === 'active');
}
