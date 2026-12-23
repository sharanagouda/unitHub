import { useEffect } from 'react';
import { Alert, BackHandler, Platform } from 'react-native';
import { navigationRef } from './RootNavigator';
import { useT } from '@i18n';

/**
 * Android hardware back button: a press anywhere other than the Home
 * tab's own root is left to React Navigation's own default handling
 * (OwnerTabs/TenantTabs' `backBehavior="initialRoute"` already pops a
 * pushed screen, or jumps back to the Home tab from any other tab) — this
 * only steps in once there's truly nothing left to go back to, so the
 * default Android behavior (silently exit) never fires unconfirmed.
 *
 * Mounted inside AppNavigator, not RootNavigator — the pre-app screens
 * (RoleSelect/SetRecovery/Splash) have no tab navigator for this to
 * inspect, and exiting from one of those without a confirmation is fine
 * (there's nothing to lose mid-onboarding).
 */
export function BackExitHandler() {
  const t = useT();
  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const handler = () => {
      const nav = navigationRef;
      if (!nav.isReady()) return false;

      const rootState = nav.getRootState();
      if (!rootState) return false;
      const activeTabRoute = rootState.routes[rootState.index];
      const isHomeTab = activeTabRoute?.name === 'Home';
      const tabStackState = activeTabRoute?.state as { index?: number } | undefined;
      const atTabRoot = !tabStackState || tabStackState.index === 0;

      if (!(isHomeTab && atTabRoot)) {
        return false; // let backBehavior="initialRoute" / stack popping handle it
      }

      Alert.alert(t('exit.title'), t('exit.body'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('exit.exit'), style: 'destructive', onPress: () => BackHandler.exitApp() },
      ]);
      return true;
    };

    const sub = BackHandler.addEventListener('hardwareBackPress', handler);
    return () => sub.remove();
  }, [t]);

  return null;
}
