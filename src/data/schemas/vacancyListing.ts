import { z } from 'zod';
import { zCalendarDate, zPaise } from './primitives';

/** A public "Find a home" listing — see @domain/vacancyListing. Written by
 *  other people's apps, so firestore.rules checks its shape too. */
export const vacancyListingDocSchema = z.object({
  id: z.string(),
  ownerId: z.string(),
  unitId: z.string(),
  propertyId: z.string(),
  title: z.string(),
  locality: z.string(),
  city: z.string(),
  cityKey: z.string(),
  addressLine: z.string(),
  mapUrl: z.string().optional(),
  floorLabel: z.string(),
  rentPaise: zPaise,
  depositPaise: zPaise,
  availableFrom: zCalendarDate,
  furnishing: z.enum(['unfurnished', 'semi', 'full']),
  preferred: z.enum(['any', 'family', 'bachelors']),
  note: z.string(),
  contactName: z.string(),
  contactPhone: z.string(),
  listedOn: zCalendarDate,
  expiresOn: zCalendarDate,
  reportedBy: z.array(z.string()),
});

export type VacancyListingDoc = z.infer<typeof vacancyListingDocSchema>;
