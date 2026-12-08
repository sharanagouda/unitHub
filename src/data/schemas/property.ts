import { z } from 'zod';
import { COUNTRY_CODES } from '@domain/countries';
import { zPropertyId, zTimestamp, zUserId } from './primitives';

/**
 * Property/Floor/Unit/Meter are simple CRUD-shaped records — nothing in
 * @domain computes over the whole object the way computeLedger/
 * generateRentPeriods/allocatePayment compute over Tenancy/RentPeriod/
 * Payment. So, like UserDoc, each gets a zod schema directly with no
 * parallel @domain interface. The one derived value in this area (a
 * meter's "shared" vs "separate" status) is a *count* over a query
 * (unitsByMeter), not a transform of any one doc's own fields — see
 * docs/DECISIONS.md #12.
 *
 * No hard delete anywhere in this group — `status` is how a property,
 * floor, unit or meter gets retired, same "history survives" philosophy
 * already applied to tenancies/payments/repairs.
 */
export const propertyDocSchema = z.object({
  id: zPropertyId,
  ownerId: zUserId,
  name: z.string().min(1),
  addressLine: z.string().min(1),
  city: z.string().min(1),
  status: z.enum(['active', 'archived']),
  // Optional, not required: real docs may predate this field. Lets the
  // Dashboard's property switcher sort newly-added properties to the end
  // instead of wherever Firestore's own (unordered) query happens to
  // return them — see OwnerHomeScreen's own sort.
  createdAt: zTimestamp.optional(),
  // Optional, same convention — a doc with no `country` predates the
  // field and resolves to India (@domain/countries' resolveCountry/
  // DEFAULT_COUNTRY), this app's original and still-default market. Set
  // once at creation (AddPropertyScreen); there is no edit path for it,
  // same as every other property field today.
  country: z.enum(COUNTRY_CODES).optional(),
});

export type PropertyDoc = z.infer<typeof propertyDocSchema>;
