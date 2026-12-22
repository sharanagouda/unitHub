import { useMMKVString } from 'react-native-mmkv';

/** MMKV key for the "Rent reminders" switch (More → Settings). Per device,
 *  like the theme: unset means on. Anything that nudges the owner about rent
 *  due (Home's "Due soon" card today, phone notifications later) checks it. */
export const REMINDERS_KEY = 'unithub.remindersEnabled';

/** Whether rent reminders are on, and a setter. Stored as a string because
 *  that's what the rest of the app's MMKV settings use. */
export function useRemindersEnabled(): [boolean, (on: boolean) => void] {
  const [stored, setStored] = useMMKVString(REMINDERS_KEY);
  return [stored !== 'off', on => setStored(on ? 'on' : 'off')];
}
