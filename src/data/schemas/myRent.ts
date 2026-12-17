import { z, type ZodType } from 'zod';
import { periodKey } from '@domain/dates';
import { type ExactOptional, zCalendarDate, zPaise, zTimestamp, zUserId } from './primitives';

/**
 * "Rent I pay" (docs/DECISIONS.md #20): a rental where the signed-in user is
 * the one paying. Private to `userId` — no landlord account is involved, and
 * firestore.rules has no other read path. Fields mirror @domain/rent/myRent.
 */
const rawMyRentalDocSchema = z.object({
  id: z.string(),
  userId: zUserId,
  landlordName: z.string().min(1),
  landlordPhone: z.string().optional(),
  landlordPan: z.string().optional(),
  address: z.string().min(1),
  rentPaise: zPaise,
  startDate: zCalendarDate,
  endDate: zCalendarDate.optional(),
  dueDay: z.number().int().min(1).max(31),
  createdAt: zTimestamp,
});
export type MyRentalDoc = ExactOptional<z.infer<typeof rawMyRentalDocSchema>>;
export const myRentalDocSchema = rawMyRentalDocSchema as unknown as ZodType<MyRentalDoc>;

const rawMyRentPaymentDocSchema = z.object({
  id: z.string(),
  userId: zUserId,
  rentalId: z.string(),
  monthKey: z.string().transform(periodKey),
  amountPaise: zPaise,
  paidOn: zCalendarDate,
  method: z.enum(['cash', 'upi', 'bank', 'other']),
  note: z.string().min(1).optional(),
  createdAt: zTimestamp,
});
export type MyRentPaymentDoc = ExactOptional<z.infer<typeof rawMyRentPaymentDocSchema>>;
export const myRentPaymentDocSchema = rawMyRentPaymentDocSchema as unknown as ZodType<MyRentPaymentDoc>;
