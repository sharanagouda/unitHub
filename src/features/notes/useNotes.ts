import { useMemo } from 'react';
import { asUserId } from '@domain/ids';
import { sortNotes } from '@domain/notes';
import { notesByUser } from '@data/refs';
import { setNoteItems } from '@data/saveNote';
import type { NoteDoc } from '@data/schemas/note';
import { useCollection } from '@data/hooks/useCollection';

export type NoteView = Omit<NoteDoc, 'updatedAt'> & { updatedAt: Date | null };

/** A Firestore Timestamp, or null for a moment after saving. */
function toDate(ts: unknown): Date | null {
  const t = ts as { toDate?: () => Date } | null;
  return t?.toDate ? t.toDate() : null;
}

/** This user's notes, pinned first then newest, and a way to tick a checklist row in place. */
export function useNotes(uid: string): {
  notes: NoteView[];
  loading: boolean;
  toggleItem: (note: NoteView, index: number) => void;
} {
  const { data, loading } = useCollection(useMemo(() => notesByUser(asUserId(uid)), [uid]));
  const notes = useMemo(() => sortNotes(data.map(n => ({ ...n, updatedAt: toDate(n.updatedAt) }))), [data]);
  function toggleItem(note: NoteView, index: number) {
    const items = note.items.map((item, i) => (i === index ? { ...item, done: !item.done } : item));
    // Fire and forget: Firestore applies it locally at once, and syncs when online.
    setNoteItems(note.id, items).catch(() => {});
  }
  return { notes, loading, toggleItem };
}
