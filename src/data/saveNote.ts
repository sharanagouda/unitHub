import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from '@react-native-firebase/firestore';
import type { UserId } from '@domain/ids';
import { cleanItems, NOTE_MAX_TEXT, type NoteItem } from '@domain/notes';
import { noteDocRef, notesCol } from './refs';

/** A fresh note id — for a new note that needs its id before saving (its reminder is keyed by it). */
export const newNoteId = (): string => doc(notesCol()).id;

/** Creates a note, or replaces one the user is editing (docs/DECISIONS.md #29). Returns its id.
 *  `create` with an `id` from newNoteId() creates the note under that id. */
export async function saveNote(input: {
  id?: string | undefined;
  create?: boolean;
  userId: UserId;
  text: string;
  items: readonly NoteItem[];
  pinned: boolean;
}): Promise<string> {
  const fields = {
    text: input.text.trim().slice(0, NOTE_MAX_TEXT),
    items: cleanItems(input.items),
    pinned: input.pinned,
    updatedAt: serverTimestamp(),
  };
  if (input.id && !input.create) {
    await updateDoc(noteDocRef(input.id), fields);
    return input.id;
  }
  const id = input.id ?? newNoteId();
  // `id` is required by the type; the converter drops it before writing (the doc id is the id).
  await setDoc(noteDocRef(id), { id, userId: input.userId, ...fields, createdAt: serverTimestamp() });
  return id;
}

/** Ticks or unticks one checklist row, straight from the list. */
export async function setNoteItems(id: string, items: readonly NoteItem[]): Promise<void> {
  await updateDoc(noteDocRef(id), { items: cleanItems(items), updatedAt: serverTimestamp() });
}

export async function setNotePinned(id: string, pinned: boolean): Promise<void> {
  await updateDoc(noteDocRef(id), { pinned, updatedAt: serverTimestamp() });
}

export async function deleteNote(id: string): Promise<void> {
  await deleteDoc(noteDocRef(id));
}
