import { generateRentPeriods } from '@domain/rent/periods';
import { todayIST } from '@domain/dates';
import { ZERO } from '@domain/money';
import { newBatch, rentPeriodDocRef } from './refs';
import type { RentPeriodDoc } from './schemas/rentPeriod';
import type { TenancyDoc } from './schemas/tenancy';

/**
 * The lazy-on-read call site generateRentPeriods' own doc comment
 * describes but that nothing in the app ever actually wires up: idempotent
 * (period ids are deterministic — `${tenancyId}_${periodKey}` — so a
 * regenerate-and-diff is always safe), so this is cheap to call on every
 * owner view of a tenancy's Ledger. Writes only whatever's missing —
 * typically nothing, once a tenancy's periods are caught up.
 *
 * Owner-only by construction: rentPeriods' create/update rule requires
 * `ownerId == caller`, so only call this for an owner viewer.
 *
 * `paidPaise`/`status` on a freshly-created period are set once, to the
 * only thing true at creation time (nothing paid yet) — LedgerScreen's own
 * `computeLedger(periods, payments)` always recomputes both live from raw
 * payments and never reads a period doc's own cached value, so these two
 * fields are never touched again after this.
 */
export async function ensureRentPeriods(tenancy: TenancyDoc, existing: readonly RentPeriodDoc[]): Promise<void> {
  const asOf = tenancy.status === 'ended' && tenancy.moveOutDate ? tenancy.moveOutDate : todayIST();
  const generated = generateRentPeriods(tenancy, asOf);

  const existingIds = new Set(existing.map(p => p.id));
  const missing = generated.filter(p => !existingIds.has(p.id));
  if (missing.length === 0) return;

  const batch = newBatch();
  for (const period of missing) {
    batch.set(rentPeriodDocRef(period.id), {
      ...period,
      ownerId: tenancy.ownerId,
      tenantUserId: tenancy.tenantUserId,
      accessExpiresAt: tenancy.accessExpiresAt,
      paidPaise: ZERO,
      status: 'pending',
    });
  }
  await batch.commit();
}
