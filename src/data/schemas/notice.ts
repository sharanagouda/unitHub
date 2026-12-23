import { z, type ZodType } from 'zod';
import { type ExactOptional, zPropertyId, zTimestamp, zUserId } from './primitives';

/**
 * A short note from an owner to the tenants of one property — "water off
 * Tuesday 10–2" (docs/DECISIONS.md #28). `tenantUserIds` is who it was sent
 * to, fixed when posted: firestore.rules lets exactly those tenants read it
 * without a get(). Never edited; the owner can delete it.
 */
const rawNoticeSchema = z.object({
  id: z.string(),
  ownerId: zUserId,
  propertyId: zPropertyId,
  message: z.string().min(1),
  tenantUserIds: z.array(z.string()),
  createdAt: zTimestamp,
});
export type NoticeDoc = ExactOptional<z.infer<typeof rawNoticeSchema>>;
export const noticeSchema = rawNoticeSchema as unknown as ZodType<NoticeDoc>;
