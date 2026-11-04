import type { ReactNode } from 'react';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';
import { ThemeProvider } from '@ui/ThemeProvider';

// Fixed, realistic (iPhone-with-notch-shaped) metrics — there's no native
// layout pass under test to measure real insets from, and
// react-native-safe-area-context's own `initialWindowMetrics` is null in
// this environment for the same reason.
const TEST_METRICS: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

/** Wraps a component under test the way `App.tsx` does, minus navigation —
 *  `Screen` (used by nearly every screen) calls `useSafeAreaInsets()`, which
 *  throws without a `SafeAreaProvider` ancestor. */
export function TestProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={TEST_METRICS}>
      <ThemeProvider>{children}</ThemeProvider>
    </SafeAreaProvider>
  );
}
