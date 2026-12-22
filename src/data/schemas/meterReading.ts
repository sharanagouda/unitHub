import { z, type ZodType } from 'zod';
import { type ExactOptional, zCalendarDate, zMeterId, zPaise, zTimestamp, zUserId } from './primitives';

/**
 * One electricity meter reading, entered by the owner (docs/DECISIONS.md
 * #25). Consumption is the difference between consecutive readings of the
 * same meter; the bill is that times the rate. Owner-only, like meters.
 */
const rawMeterReadingDocSchema = z.object({
  id: z.string(),
  ownerId: zUserId,
  meterId: zMeterId,
  date: zCalendarDate,
  /** The meter's display, in units (kWh). */
  reading: z.number().min(0),
  /** Price per unit, in paise — remembered from the last reading. */
  ratePaise: zPaise,
  createdAt: zTimestamp,
});

export type MeterReadingDoc = ExactOptional<z.infer<typeof rawMeterReadingDocSchema>>;
export const meterReadingDocSchema = rawMeterReadingDocSchema as unknown as ZodType<MeterReadingDoc>;
