/**
 * @format
 */

import { SafeAreaProvider } from 'react-native-safe-area-context';
import { initAppCheckInRelease } from '@lib/appCheck';
import { initCrashReporting } from '@lib/crashReporting';
import { connectEmulatorsInDev } from '@lib/firebaseEmulators';
import { useDeepLinkInvite } from '@lib/useDeepLinkInvite';
import { RootNavigator } from '@navigation/RootNavigator';
import { ThemeProvider } from '@ui/ThemeProvider';
import { ErrorBoundary } from '@ui/components/ErrorBoundary';
import { NetworkStatusBanner } from '@ui/components/NetworkStatusBanner';

// Module scope, not inside a component: must run before any Firebase call a
// hook below might make — there's no ordering guarantee between effects.
initCrashReporting();
initAppCheckInRelease();
connectEmulatorsInDev();

function App() {
  useDeepLinkInvite();

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ErrorBoundary>
          <RootNavigator />
          <NetworkStatusBanner />
        </ErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export default App;
