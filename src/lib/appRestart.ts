import { NativeModules, Platform } from 'react-native';

type RestartModule = { restart?: () => void } | undefined;

/** True where the app can restart itself (Android). Elsewhere the user closes and reopens it. */
export function canRestartApp(): boolean {
  return Platform.OS === 'android' && typeof (NativeModules.AppRestart as RestartModule)?.restart === 'function';
}

/** Restarts the app process, so a layout-direction change (Urdu, Arabic) takes effect. */
export function restartApp(): void {
  if (!canRestartApp()) return;
  (NativeModules.AppRestart as RestartModule)?.restart?.();
}
