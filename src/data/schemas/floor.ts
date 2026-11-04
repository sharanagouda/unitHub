import { z } from 'zod';
import { zFloorId, zPropertyId, zUserId } from './primitives';

// See property.ts's doc comment for why this is a bare zod schema.
export const floorDocSchema = z.object({
  id: zFloorId,
  ownerId: zUserId,
  propertyId: zPropertyId,
  label: z.string().min(1),
  status: z.enum(['active', 'archived']),
});

export type FloorDoc = z.infer<typeof floorDocSchema>;
