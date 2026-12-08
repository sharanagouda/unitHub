import { getApp } from '@react-native-firebase/app';
import { initializeAppCheck, ReactNativeFirebaseAppCheckProvider } from '@react-native-firebase/app-check';

let started = false;

/**
 * Attests that requests come from the genuine, unmodified UnitHub app —
 * App Attest on iOS (DeviceCheck fallback), Play Integrity on Android.
 * Tokens then ride along on every Firestore/Storage/Functions call.
 *
 * Release builds only: `__DEV__` builds talk to the emulator suite
 * (connectEmulatorsInDev), which never checks App Check, so a debug
 * provider and its console-registered token would buy nothing there.
 *
 * Whether a missing/invalid token is actually *rejected* is decided
 * server-side and rolled out separately — functions/src/lib/callable.ts's
 * ENFORCE_APP_CHECK, and Firestore/Storage enforcement in the console
 * (docs/SETUP.md §9). Call once, before any Firebase call.
 */
export function initAppCheckInRelease(): void {
  if (__DEV__ || started) return;
  started = true;

  const provider = new ReactNativeFirebaseAppCheckProvider();
  provider.configure({
    android: { provider: 'playIntegrity' },
    apple: { provider: 'appAttestWithDeviceCheckFallback' },
  });
  initializeAppCheck(getApp(), { provider, isTokenAutoRefreshEnabled: true });
}
