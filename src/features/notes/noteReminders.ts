import { useMMKVString } from 'react-native-mmkv';
import { cancelReminder, scheduleReminder } from '@lib/localReminders';
import { currentT as t } from '@i18n';

/**
 * A note's reminder lives on this phone only (an alarm can't ring on another
 * one anyway): MMKV keeps note id → time, for the list and the editor to
 * show, and the native side rings it (DECISIONS #30).
 */
export const NOTE_REMINDERS_KEY = 'unithub.noteReminders';

const alarmId = (noteId: string) => `note-${noteId}`;

function parse(raw: string | undefined): Record<string, number> {
  try {
    const value: unknown = raw ? JSON.parse(raw) : {};
    return value && typeof value === 'object' ? (value as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export interface NoteReminders {
  /** When a note's reminder rings, if it's still to come. */
  get: (noteId: string) => Date | undefined;
  set: (noteId: string, at: Date, body: string) => void;
  clear: (noteId: string) => void;
}

export function useNoteReminders(): NoteReminders {
  const [raw, setRaw] = useMMKVString(NOTE_REMINDERS_KEY);
  const map = parse(raw);
  const now = Date.now();
  return {
    get: noteId => {
      const at = map[noteId];
      return at !== undefined && at > now ? new Date(at) : undefined;
    },
    set: (noteId, at, body) => {
      scheduleReminder(alarmId(noteId), at, t('notes.reminderTitle'), body, t('notes.reminderChannel'));
      // Drop ones that have rung, so the map doesn't grow forever.
      const next = Object.fromEntries(Object.entries(map).filter(([, ms]) => ms > now));
      setRaw(JSON.stringify({ ...next, [noteId]: at.getTime() }));
    },
    clear: noteId => {
      cancelReminder(alarmId(noteId));
      if (!(noteId in map)) return;
      setRaw(JSON.stringify(Object.fromEntries(Object.entries(map).filter(([id]) => id !== noteId))));
    },
  };
}
