import type { MoveInChange } from '@domain/rent/moveIn';
import { chargeToFirestore } from './saveCharges';
import { newBatch, rentPeriodDocRef, tenancyDocRef } from './refs';
import type { RentPeriodDoc } from './schemas/rentPeriod';
import type { TenancyId } from '@domain/ids';

/**
 * Writes a move-in correction planned by @domain/rent/moveIn in one batch:
 * the tenancy's date, first rent and charges, the stored months it keeps
 * and the unpaid ones that now fall outside the tenancy.
 */
export async function saveMoveInChange(
  tenancyId: TenancyId,
  plan: Extract<MoveInChange<RentPeriodDoc>, { ok: true }>,
  /** Other tenancy fields saved with it (Edit tenant's name, phone…). */
  otherFields: Record<string, unknown> = {},
): Promise<void> {
  const batch = newBatch();
  batch.update(tenancyDocRef(tenancyId), {
    ...otherFields,
    moveInDate: plan.tenancy.moveInDate,
    rentRevisions: plan.tenancy.rentRevisions.map(r => ({ effectiveFrom: r.effectiveFrom, rentPaise: r.rentPaise })),
    charges: plan.tenancy.charges.map(chargeToFirestore),
  });
  for (const p of plan.deletes) batch.delete(rentPeriodDocRef(p.id));
  for (const p of plan.updates) {
    batch.update(rentPeriodDocRef(p.id), {
      from: p.from,
      to: p.to,
      dueDate: p.dueDate,
      rentPaise: p.rentPaise,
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
