/**
 * A tenant's private notes (docs/DECISIONS.md #29): plain text or a
 * checklist, pinned ones at the top of the list. Pure decisions only; the Firestore writes
 * live in @data/saveNote.
 */

export const NOTE_MAX_TEXT = 5000;
export const NOTE_MAX_ITEMS = 100;
export const NOTE_ITEM_MAX = 200;

export interface NoteItem {
  text: string;
  done: boolean;
}

interface NoteLike {
  pinned: boolean;
  updatedAt: Date | null;
}

/** Pinned first, then most recently changed. `updatedAt` is null only for a moment after saving. */
export function sortNotes<T extends NoteLike>(notes: readonly T[]): T[] {
  const time = (n: T) => n.updatedAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  return [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || time(b) - time(a));
}

/** Checklist rows as saved: trimmed, capped, blank ones dropped. */
export function cleanItems(items: readonly NoteItem[]): NoteItem[] {
  return items
    .map(i => ({ text: i.text.trim().slice(0, NOTE_ITEM_MAX), done: i.done }))
    .filter(i => i.text.length > 0)
    .slice(0, NOTE_MAX_ITEMS);
}

/** Nothing worth saving: no text and no checklist row with text. */
export function isEmptyNote(text: string, items: readonly NoteItem[]): boolean {
  return text.trim().length === 0 && cleanItems(items).length === 0;
}

/** "2/5" for a checklist, or null for a text note. */
export function checklistProgress(items: readonly NoteItem[]): string | null {
  if (items.length === 0) return null;
  return `${items.filter(i => i.done).length}/${items.length}`;
}
