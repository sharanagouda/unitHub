/**
 * @format
 */

import { SafeAreaProvider } from 'react-native-safe-area-context';
import { initAppCheckInRelease } from '@lib/appCheck';
import { connectEmulatorsInDev } from '@lib/firebaseEmulators';
import { useDeepLinkInvite } from '@lib/useDeepLinkInvite';
import { RootNavigator } from '@navigation/RootNavigator';
import { ThemeProvider } from '@ui/ThemeProvider';
import { NetworkStatusBanner } from '@ui/components/NetworkStatusBanner';

// Module scope, not inside a component: must run before any Firebase call a
// hook below might make — there's no ordering guarantee between effects.
initAppCheckInRelease();
connectEmulatorsInDev();

function App() {
  useDeepLinkInvite();

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <RootNavigator />
        <NetworkStatusBanner />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export default App;
