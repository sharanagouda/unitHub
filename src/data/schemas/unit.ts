import { z } from 'zod';
import { zFloorId, zMeterId, zPropertyId, zUnitId, zUserId } from './primitives';

/**
 * See property.ts's doc comment for why this is a bare zod schema.
 *
 * `meterId` is nullable: a unit with no meter linked yet, or one that isn't
 * separately metered. Whether a linked meter is "separate" (one unit) or
 * "shared" (2+ units) is never stored here or on the meter — see
 * `@data/refs`'s `unitsByMeter` and docs/DECISIONS.md #12.
 */
export const unitDocSchema = z.object({
  id: zUnitId,
  ownerId: zUserId,
  propertyId: zPropertyId,
  floorId: zFloorId.nullable(),
  label: z.string().min(1),
  meterId: zMeterId.nullable(),
  status: z.enum(['active', 'archived']),
  // Optional, not nullable: real docs in the production project may
  // predate this field entirely, and `.optional()` (missing key allowed)
  // is this schema layer's convention for that, vs `.nullable()` (key
  // required, value may be null) for a field every doc has always had.
  // Free text ("1 BHK", "Studio", "3.5 BHK") rather than an enum — same
  // plain-string shape as `label`.
  bhkType: z.string().min(1).optional(),
});

export type UnitDoc = z.infer<typeof unitDocSchema>;
