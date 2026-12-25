import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

/**
 * Phone notifications at a set time, with no server (DECISIONS #30): the
 * Android side (ReminderScheduler.kt) keeps them across reboots. Elsewhere
 * — iOS, tests — these do nothing.
 */
interface RemindersNative {
  schedule(id: string, atMs: number, title: string, body: string, channelName: string): void;
  cancel(id: string): void;
}

const native = (NativeModules as { Reminders?: RemindersNative }).Reminders;

/** Asks for permission to show notifications (Android 13+). True when allowed. */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android' || !native) return false;
  if (Number(Platform.Version) < 33) return true;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export function scheduleReminder(id: string, at: Date, title: string, body: string, channelName: string): void {
  native?.schedule(id, at.getTime(), title, body, channelName);
}

export function cancelReminder(id: string): void {
  native?.cancel(id);
}
