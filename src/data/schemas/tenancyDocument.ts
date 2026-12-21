import { z, type ZodType } from 'zod';
import { type ExactOptional, zTenancyId, zTimestamp, zUserId } from './primitives';

/**
 * Tenant documents (docs/DECISIONS.md #22): photos of the ID proof,
 * agreement etc. an owner collects, stored in Firestore itself (no Cloud
 * Storage on the free plan). Split in two so the list stays light: this
 * small metadata doc is what lists subscribe to, and the compressed JPEG
 * lives in `tenancyDocumentFiles/{same id}`, read only when opened. Both
 * are owner-only and are deleted when the tenancy ends.
 */
const rawTenancyDocumentSchema = z.object({
  id: z.string(),
  ownerId: zUserId,
  tenancyId: zTenancyId,
  label: z.string().min(1),
  mimeType: z.literal('image/jpeg'),
  sizeBytes: z.number().int().nonnegative(),
  createdAt: zTimestamp,
});
export type TenancyDocumentDoc = ExactOptional<z.infer<typeof rawTenancyDocumentSchema>>;
export const tenancyDocumentSchema = rawTenancyDocumentSchema as unknown as ZodType<TenancyDocumentDoc>;

const rawTenancyDocumentFileSchema = z.object({
  id: z.string(),
  ownerId: zUserId,
  tenancyId: zTenancyId,
  /** Base64 JPEG, without a data: prefix. */
  data: z.string().min(1),
});
export type TenancyDocumentFileDoc = ExactOptional<z.infer<typeof rawTenancyDocumentFileSchema>>;
export const tenancyDocumentFileSchema = rawTenancyDocumentFileSchema as unknown as ZodType<TenancyDocumentFileDoc>;
