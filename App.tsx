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
import { createMMKV } from 'react-native-mmkv';
import { LANGUAGE_KEY, syncLayoutDirection } from '@i18n';
import { applyDeviceDefaults } from './src/i18n/deviceLocale';

// Module scope, not inside a component: must run before any Firebase call a
// hook below might make — there's no ordering guarantee between effects.
initCrashReporting();
initAppCheckInRelease();
connectEmulatorsInDev();
// First launch: the phone's language and currency, until the person picks their own.
applyDeviceDefaults();
// Right-to-left for Urdu/Arabic; a mismatch is fixed here and shows from the next launch.
syncLayoutDirection(createMMKV().getString(LANGUAGE_KEY) ?? 'en');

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
