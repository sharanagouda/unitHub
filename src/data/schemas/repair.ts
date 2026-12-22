import { z } from 'zod';
import { zExpenseId, zPaise, zRepairId, zTenancyId, zTimestamp, zUnitId, zUserId } from './primitives';

/**
 * The Firestore shape of a reported repair/issue. A bare schema, not the
 * raw+ExactOptional+cast-back pattern payment.ts/expense.ts/meter.ts use —
 * every field here is "present, possibly null, filled in later" (the same
 * category as tenancy.ts's moveOutDate/claimedAt), never "key may be
 * entirely absent" (expense.ts's note, meter.ts's label).
 */
export const repairDocSchema = z.object({
  id: zRepairId,
  ownerId: zUserId,
  tenancyId: zTenancyId,
  unitId: zUnitId, // denormalized, same convention as rentPeriods/rentPayments off tenancies

  // Null when the tenancy was still unclaimed at report time (e.g. the
  // owner logged it on an unclaimed tenant's behalf).
  tenantUserId: zUserId.nullable(),
  // Whoever actually created this doc — not necessarily tenantUserId, since
  // an owner may log a repair the tenant never reported. See firestore.rules.
  reportedByUid: zUserId,

  // Mirrors TenancyDoc's field of the same name — denormalized here too so
  // firestore.rules' isTenantOf() never needs a get(), and so a moved-out
  // tenant's read access on an old repair actually lapses, same as every
  // other tenant-readable collection in this app.
  accessExpiresAt: zTimestamp.nullable(),

  title: z.string().min(1),
  // Report-time attachments — optional (may be empty), capped at 5. Never
  // "key absent": always an array, even when the tenant added no photos.
  photoUrls: z.array(z.string()).max(5),
  status: z.enum(['open', 'completed']),

  reportedAt: zTimestamp,
  completedAt: zTimestamp.nullable(),
  completedBy: z.enum(['owner', 'tenant']).nullable(),

  // A typed back-reference to the auto-created Expense, not a text-matched
  // note — consistent with this codebase's branded-id philosophy. delete:
  // if false on both collections means this can never dangle on a deleted
  // expense, so there's no orphan-cleanup path to build.
  expenseId: zExpenseId.nullable(),

  // What closing it cost, entered when it's marked completed — so the
  // Completed list can total what was spent. `costPaise` is what the owner
  // paid (also logged as an Expense); `tenantCostPaise` what the tenant
  // paid (also logged in their personal expenses). Absent on older repairs.
  costPaise: zPaise.nullable().optional(),
  tenantCostPaise: zPaise.nullable().optional(),
});

export type RepairDoc = z.infer<typeof repairDocSchema>;
