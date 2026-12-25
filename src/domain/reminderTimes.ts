/** The reminder times offered on a note (DECISIONS #30), in the phone's own time zone. */
export type ReminderPreset = 'tomorrow' | 'weekend' | 'nextWeek';

/** 9 AM on the day `days` after `now`. */
function morningAfter(now: Date, days: number): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 9, 0, 0, 0);
  return d;
}

export function presetTime(preset: ReminderPreset, now: Date): Date {
  switch (preset) {
    case 'tomorrow':
      return morningAfter(now, 1);
    case 'weekend': {
      // The coming Saturday; tomorrow if today is Friday, next week's if it's Saturday.
      const untilSaturday = (6 - now.getDay() + 7) % 7 || 7;
      return morningAfter(now, untilSaturday);
    }
    case 'nextWeek': {
      // The coming Monday.
      const untilMonday = (1 - now.getDay() + 7) % 7 || 7;
      return morningAfter(now, untilMonday);
    }
  }
}

/** 9 AM on a picked "YYYY-MM-DD" day, or null if it's not in the future. */
export function pickedDayTime(day: string, now: Date): Date | null {
  const [y, m, d] = day.split('-').map(Number);
  if (!y || !m || !d) return null;
  const at = new Date(y, m - 1, d, 9, 0, 0, 0);
  return at.getTime() > now.getTime() ? at : null;
}

/** The notification's text: the note's first line, or its first checklist row. */
export function reminderBody(text: string, items: readonly { text: string }[]): string {
  const line = text.trim().split('\n')[0]?.trim();
  if (line) return line.slice(0, 120);
  return items.find(i => i.text.trim())?.text.trim().slice(0, 120) ?? '';
}
