import { z } from 'zod';
import {
  zCalendarDate,
  zPaise,
  zPeriodKey,
  zRentPeriodId,
  zTenancyId,
  zTimestamp,
  zUserId,
} from './primitives';

/**
 * The Firestore shape of a rent period: every field `@domain/types`'s
 * `RentPeriod` declares, plus the fields that exist only for queries and
 * rules — `ownerId` / `tenantUserId` (see firestore.rules and
 * firestore.indexes.json), and `paidPaise` / `status`, a cache of what
 * `computeLedger` derives from payments. `@domain/rent/ledger`'s comment on
 * `computeLedger` is the source of truth this cache must agree with; it is
 * never itself the source of truth.
 *
 * `accessExpiresAt` mirrors `TenancyDoc`'s field of the same name (see its
 * doc comment) — denormalized here too so `firestore.rules`' tenant-read
 * check never needs a get() on the parent tenancy.
 */
export const rentPeriodDocSchema = z.object({
  id: zRentPeriodId,
  tenancyId: zTenancyId,
  ownerId: zUserId,
  tenantUserId: zUserId.nullable(),
  accessExpiresAt: zTimestamp.nullable(),

  key: zPeriodKey,
  from: zCalendarDate,
  to: zCalendarDate,
  dueDate: zCalendarDate,

  rentPaise: zPaise,
  lineItems: z.array(
    z.object({
      label: z.string().min(1),
      amountPaise: zPaise,
      // A share of a split expense (@domain/rent/splitBill).
      expenseId: z.string().optional(),
      // From one of the tenancy's recurring charges (@domain/rent/charges).
      chargeId: z.string().optional(),
    }),
  ),
  expectedPaise: zPaise,

  paidPaise: zPaise,
  status: z.enum(['paid', 'partial', 'pending']),
});

export type RentPeriodDoc = z.infer<typeof rentPeriodDocSchema>;
