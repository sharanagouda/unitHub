import { NativeModules, Platform } from 'react-native';

/** Android only: dark nav-bar icons on a light theme, light icons on dark. No-op elsewhere. */
export function setNavigationBarStyle(mode: 'light' | 'dark'): void {
  if (Platform.OS !== 'android') return;
  const mod = NativeModules.SystemBars as { setNavigationBarStyle?: (dark: boolean) => void } | undefined;
  mod?.setNavigationBarStyle?.(mode === 'dark');
}
