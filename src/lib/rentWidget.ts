import { useEffect } from 'react';
import { NativeModules } from 'react-native';

/**
 * The home-screen widget (RentWidget.kt) shows whatever the app last saved
 * here: a title and two lines, already translated (DECISIONS #30). Does
 * nothing where there's no widget (iOS, tests).
 */
const native = (NativeModules as { RentWidget?: { update(title: string, line1: string, line2: string): void } }).RentWidget;

export function updateRentWidget(title: string, line1: string, line2 = ''): void {
  native?.update(title, line1, line2);
}

/** Back to "Open UnitHub to see this month's rent" — on sign-out, so the next person doesn't see it. */
export function clearRentWidget(): void {
  native?.update('', '', '');
}

/** Saves the widget's text whenever it changes; `null` while data is loading. */
export function useRentWidget(text: { title: string; line1: string; line2: string } | null): void {
  const title = text?.title;
  const line1 = text?.line1;
  const line2 = text?.line2;
  useEffect(() => {
    if (title !== undefined && line1 !== undefined) updateRentWidget(title, line1, line2);
  }, [title, line1, line2]);
}
