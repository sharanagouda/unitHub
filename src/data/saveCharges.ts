import { periodsToSync, type RecurringCharge } from '@domain/rent/charges';
import { newBatch, rentPeriodDocRef, tenancyDocRef } from './refs';
import type { RentPeriodDoc } from './schemas/rentPeriod';
import type { TenancyDoc } from './schemas/tenancy';

/** A fresh id for a recurring charge — unique within its tenancy is enough. */
export function newChargeId(): string {
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Firestore rejects `undefined` fields, so an open-ended charge is written
 *  without `toKey` rather than with `toKey: undefined`. */
function toFirestore(c: RecurringCharge) {
  return {
    id: c.id,
    label: c.label,
    amountPaise: c.amountPaise,
    fromKey: c.fromKey,
    ...(c.toKey !== undefined ? { toKey: c.toKey } : {}),
  };
}

/**
 * Saves a tenancy's recurring charges and, in the same batch, brings every
 * stored month of it in line with them (@domain/rent/charges' withCharges).
 * Months not written yet need nothing: they're generated with the charges.
 * Owner-only, like every tenancy and rent-period write.
 */
export async function saveTenancyCharges(
  tenancy: TenancyDoc,
  storedPeriods: readonly RentPeriodDoc[],
  charges: readonly RecurringCharge[],
): Promise<void> {
  const batch = newBatch();
  batch.update(tenancyDocRef(tenancy.id), { charges: charges.map(toFirestore) });
  const own = storedPeriods.filter(p => p.tenancyId === tenancy.id);
  for (const p of periodsToSync(own, charges)) {
    batch.update(rentPeriodDocRef(p.id), {
      lineItems: p.lineItems.map(li => ({
        label: li.label,
        amountPaise: li.amountPaise,
        ...(li.expenseId !== undefined ? { expenseId: li.expenseId } : {}),
        ...(li.chargeId !== undefined ? { chargeId: li.chargeId } : {}),
      })),
      expectedPaise: p.expectedPaise,
    });
  }
  await batch.commit();
}

export { toFirestore as chargeToFirestore };
