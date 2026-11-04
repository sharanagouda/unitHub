import { z, type ZodType } from 'zod';
import { type ExactOptional, zMeterId, zPropertyId, zUserId } from './primitives';

const rawMeterDocSchema = z.object({
  id: zMeterId,
  ownerId: zUserId,
  propertyId: zPropertyId,
  // The electricity board's own reference/registration number for this
  // connection — the real-world identifier printed on the bill, not one
  // UnitHub invents.
  rrNumber: z.string().min(1),
  label: z.string().min(1).optional(),
  status: z.enum(['active', 'archived']),
});

// See property.ts's doc comment for why this is a bare zod schema, and
// primitives.ts's ExactOptional doc comment (also used by payment.ts) for
// why this cast-back is needed under exactOptionalPropertyTypes.
export type MeterDoc = ExactOptional<z.infer<typeof rawMeterDocSchema>>;
export const meterDocSchema = rawMeterDocSchema as unknown as ZodType<MeterDoc>;
