import { I18nManager, StatusBar } from 'react-native';
import {
  createNavigationContainerRef,
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  type Theme as NavTheme,
} from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { updateDoc } from '@react-native-firebase/firestore';
import { setNavigationBarStyle } from '@lib/systemBars';
import { setCrashUser } from '@lib/crashReporting';
import { EmailAccountScreen } from '@features/auth/EmailAccountScreen';
import { RoleSelectScreen } from '@features/auth/RoleSelectScreen';
import { asUserId } from '@domain/ids';
import { userDocRef } from '@data/refs';
import { SetRecoveryScreen } from '@features/auth/SetRecoveryScreen';
import { useAuthBootstrap } from '@lib/useAuthBootstrap';
import { useAuthUser } from '@lib/useAuthUser';
import { useTheme } from '@ui/ThemeProvider';
import { AppNavigator } from './AppNavigator';
import { CenteredMessage } from './CenteredMessage';
import { SplashScreen } from './SplashScreen';

/** Reuses React Navigation's own font metrics (platform-correct) and swaps
 *  in our color tokens, so native-stack header chrome matches dark mode
 *  too, not just screen content. */
function toNavigationTheme(theme: ReturnType<typeof useTheme>): NavTheme {
  const base = theme.mode === 'dark' ? DarkTheme : DefaultTheme;
  return {
    ...base,
    dark: theme.mode === 'dark',
    colors: {
      ...base.colors,
      primary: theme.colors.primary,
      background: theme.colors.background,
      card: theme.colors.surface,
      text: theme.colors.text,
      border: theme.colors.border,
    },
  };
}

// Module scope, not inside the component — BackExitHandler.tsx (mounted
// inside AppNavigator, once the actual tab navigator exists) reads this
// same ref to inspect navigation state on the hardware back button.
// Untyped on purpose: it needs to work across both OwnerTabParamList and
// TenantTabParamList, and only ever reads route names/nested state, never
// navigates with a param shape that would need the real union type.
export const navigationRef = createNavigationContainerRef();

/** The splash stays up at least this long, so it reads as a deliberate
 *  brand moment rather than a flash, even when sign-in resolves at once. */
export const MIN_SPLASH_MS = 1500;

export function RootNavigator() {
  const theme = useTheme();
  const { user, initializing, signInError } = useAuthUser();
  const bootstrap = useAuthBootstrap(user);

  // Crash reports grouped by account (a random uid — no personal data).
  const uid = user?.uid ?? null;
  useEffect(() => {
    setCrashUser(uid);
  }, [uid]);

  const [minSplashDone, setMinSplashDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setMinSplashDone(true), MIN_SPLASH_MS);
    return () => clearTimeout(t);
  }, []);

  let content;
  if (initializing || !minSplashDone) {
    content = <SplashScreen />;
  } else if (!user) {
    // Anonymous sign-in is near-instant and automatic (useAuthUser) — there
    // is no sign-in screen to show while it resolves. Phone verification
    // (AuthNavigator/PhoneSignInScreen) stays dormant, unwired, for later.
    content = signInError ? <CenteredMessage text={signInError} /> : <SplashScreen />;
  } else if (bootstrap.phase === 'needsRole') {
    content = <RoleSelectScreen />;
  } else if (bootstrap.phase === 'needsRecovery') {
    content = <SetRecoveryScreen />;
  } else if (bootstrap.phase === 'needsEmail') {
    // Free-plan owner with no email yet — mandatory, no way back (see
    // EmailAccountScreen). Writing the email re-renders the bootstrap.
    content = (
      <EmailAccountScreen
        mode="secure"
        onAttached={email => updateDoc(userDocRef(asUserId(user.uid)), { email })}
      />
    );
  } else if (bootstrap.phase === 'error') {
    content = <CenteredMessage text={bootstrap.message} />;
  } else if (bootstrap.phase !== 'ready') {
    // Still resolving the account (idle/running) — keep the splash up
    // rather than swapping to a plain "Setting up…" screen for a moment.
    content = <SplashScreen />;
  } else {
    content = <AppNavigator user={user} />;
  }

  // Match Android's navigation-bar buttons to the in-app theme (not the
  // phone's system theme), whenever it changes — except on the splash,
  // which is brand green in both themes and so always needs light buttons.
  const showingSplash = content.type === SplashScreen;
  const navBarMode = showingSplash ? 'dark' : theme.mode;
  useEffect(() => {
    setNavigationBarStyle(navBarMode);
  }, [navBarMode]);

  return (
    // Headers and back buttons follow the layout direction the app started
    // in (right-to-left for Urdu and Arabic, see syncLayoutDirection).
    <NavigationContainer
      ref={navigationRef}
      theme={toNavigationTheme(theme)}
      direction={I18nManager.getConstants().isRTL ? 'rtl' : 'ltr'}
    >
      <StatusBar barStyle={theme.mode === 'dark' ? 'light-content' : 'dark-content'} />
      {content}
    </NavigationContainer>
  );
}
