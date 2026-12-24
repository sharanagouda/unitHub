import { z, type ZodType } from 'zod';
import { type ExactOptional, zTimestamp, zUserId } from './primitives';

/**
 * A private note: free text, a checklist, or both (docs/DECISIONS.md #29).
 * Only `userId` can read or write it — no owner path, like personalExpenses.
 */
const rawNoteSchema = z.object({
  id: z.string(),
  userId: zUserId,
  text: z.string(),
  items: z.array(z.object({ text: z.string(), done: z.boolean() })),
  pinned: z.boolean(),
  createdAt: zTimestamp,
  updatedAt: zTimestamp,
});
export type NoteDoc = ExactOptional<z.infer<typeof rawNoteSchema>>;
export const noteSchema = rawNoteSchema as unknown as ZodType<NoteDoc>;
