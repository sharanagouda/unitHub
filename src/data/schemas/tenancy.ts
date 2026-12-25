import { z } from 'zod';
import { zCalendarDate, zPaise, zPeriodKey, zTenancyId, zTimestamp, zUnitId, zUserId } from './primitives';

/**
 * The Firestore shape of a tenancy: every field `@domain/types`'s `Tenancy`
 * declares, plus the fields docs/tenant-claim.md's claim flow needs, none of
 * which bear on rent math (so none live on the domain type):
 *
 *   - `createdAt`   — when the recycled-number safety window (functions/src/
 *                     logic/claimTenantInvite.ts) starts counting from.
 *   - `inviteToken` / `inviteSentAt` — set by the `createTenantInvite`
 *                     callable; `inviteToken` is opaque and only ever
 *                     compared server-side, never parsed client-side.
 *   - `claimedAt`   — set by `claimTenantInvite` when the tenant claims.
 *   - `accessExpiresAt` — null while active; a Timestamp ~12 months after
 *                     move-out once code transitions the tenancy to
 *                     'ended' — see docs/DECISIONS.md #9, which also flags
 *                     that nothing sets this yet (that transition itself is
 *                     deferred CRUD). `firestore.rules`' `isTenantOf` is
 *                     what actually enforces this; it must stay denormalized
 *                     here (and onto rentPeriods/rentPayments) rather than
 *                     looked up, so a rule never needs a get().
 *
 * `TenancyDoc` is still a structural superset of `Tenancy`, so it can be
 * passed anywhere a domain `Tenancy` is expected (generateRentPeriods,
 * rentOn, ...).
 */
export const tenancyDocSchema = z.object({
  id: zTenancyId,
  ownerId: zUserId,
  unitId: zUnitId,

  tenantUserId: zUserId.nullable(),
  tenantName: z.string().min(1),
  tenantPhone: z.string().min(1),

  moveInDate: zCalendarDate,
  moveOutDate: zCalendarDate.nullable(),
  status: z.enum(['active', 'ended']),

  rentRevisions: z.array(
    z.object({
      effectiveFrom: zCalendarDate,
      rentPaise: zPaise,
    }),
  ),

  dueDay: z.number().int().min(1).max(31),
  depositPaise: zPaise,

  cycle: z.enum(['calendar-month', 'anniversary']),
  proration: z.enum(['full-month', 'prorated']),

  createdAt: zTimestamp,
  inviteToken: z.string().nullable(),
  inviteSentAt: zTimestamp.nullable(),
  claimedAt: zTimestamp.nullable(),
  accessExpiresAt: zTimestamp.nullable(),

  // Set by the createLinkCode callable, cleared by redeemLinkCode once
  // claimed — the free-of-cost replacement for the phone-verified invite
  // above. Optional: every tenancy that predates this feature has neither.
  linkCode: z.string().nullable().optional(),
  linkCodeExpiresAt: zTimestamp.nullable().optional(),

  // The owner's "Rent collected" setting (More), copied here so the tenant
  // — who can't read the owner's user doc — sees the same rent month and
  // due dates. Absent on older tenancies: the default (after the month).
  rentCollection: z.enum(['advance', 'arrears']).optional(),

  // The owner's name, phone, PAN and UPI ID, copied here for the same reason
  // (the tenant can't read the owner's user doc): the tenant's Home shows
  // the owner's contact, receipts and the yearly statement print the name
  // and PAN, and "Pay by UPI" needs the UPI ID (DECISIONS #30). Kept in step
  // by @data/ownerProfile.
  ownerName: z.string().optional(),
  ownerPhone: z.string().optional(),
  ownerPan: z.string().optional(),
  ownerUpiId: z.string().optional(),

  // When the rental agreement ends (most run 11 months) — Home reminds the
  // owner a month ahead to renew or give notice. Optional.
  agreementEndDate: zCalendarDate.nullable().optional(),

  // Agreed charges on top of rent — maintenance, a fixed water charge —
  // per tenancy, so houses of the same owner can differ (@domain/rent/charges).
  charges: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        amountPaise: zPaise,
        fromKey: zPeriodKey,
        toKey: zPeriodKey.optional(),
      }),
    )
    .optional(),
});

export type TenancyDoc = z.infer<typeof tenancyDocSchema>;
