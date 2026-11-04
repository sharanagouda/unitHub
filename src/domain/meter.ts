import { paise, type Paise } from './money';
import type { UnitId } from './ids';

export interface MeterShare {
  unitId: UnitId;
  amountPaise: Paise;
}

/**
 * Split a shared meter's total bill across the units currently on it, as
 * evenly as integer paise allows.
 *
 * `totalPaise % unitIdsInStableOrder.length` extra paise go one each to the
 * units earliest in `unitIdsInStableOrder` — the caller must pass a stable
 * order (e.g. units sorted by id), so re-splitting the same inputs always
 * produces the same shares, never an order-dependent one.
 *
 * Invariant this is built to never violate: sum(result.amountPaise) ===
 * totalPaise, always. No paisa is ever dropped or invented — the same rule
 * @domain/money states for every other money computation in this app.
 */
export function splitMeterBillAcrossUnits(
  totalPaise: Paise,
  unitIdsInStableOrder: readonly UnitId[],
): readonly MeterShare[] {
  if (totalPaise < 0) {
    throw new Error(`Cannot split a negative bill: ${totalPaise} paise`);
  }
  const n = unitIdsInStableOrder.length;
  if (n === 0) {
    throw new Error('Cannot split a meter bill across zero units');
  }

  const base = Math.floor(totalPaise / n);
  const remainder = totalPaise % n;

  return unitIdsInStableOrder.map((unitId, i) => ({
    unitId,
    amountPaise: paise(base + (i < remainder ? 1 : 0)),
  }));
}
