import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

/**
 * Offline only on a *definite* report. NetInfo's first event at app start
 * routinely carries `isConnected`/`isInternetReachable` as `null` ("not
 * checked yet") — treating that as offline is what made the app announce
 * "No internet connection" on every launch.
 */
export function isDefinitelyOffline(state: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>): boolean {
  return state.isConnected === false || state.isInternetReachable === false;
}

/** How long after returning to the foreground network reports are ignored. */
export const RESUME_SETTLE_MS = 3000;

const isForeground = (state: unknown) => state !== 'background' && state !== 'inactive';

/**
 * False while the app is in the background, and for RESUME_SETTLE_MS after
 * it comes back. With the screen off, Android suspends the app's network and
 * NetInfo reports "offline"; JS timers are paused too, so on wake a pending
 * "show the banner" timer fires at once — before the reconnect report lands.
 * That was the "You're offline" flash every time the screen turned on.
 */
export function useAppSettled(): boolean {
  const [settled, setSettled] = useState(() => isForeground(AppState.currentState));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const subscription = AppState.addEventListener('change', next => {
      if (timer) clearTimeout(timer);
      setSettled(false);
      if (next === 'active') timer = setTimeout(() => setSettled(true), RESUME_SETTLE_MS);
    });
    return () => {
      subscription.remove();
      if (timer) clearTimeout(timer);
    };
  }, []);
  return settled;
}

/**
 * Live "is the device definitely offline" — false until NetInfo says
 * otherwise. While the app is backgrounded or just resumed (see
 * useAppSettled) it holds its last confirmed value instead of following
 * NetInfo, then re-checks once things settle.
 */
export function useDeviceOffline(): boolean {
  const [reported, setReported] = useState(false);
  const [offline, setOffline] = useState(false);
  const settled = useAppSettled();
  const wasSettled = useRef(settled);

  useEffect(() => NetInfo.addEventListener(state => setReported(isDefinitelyOffline(state))), []);

  useEffect(() => {
    if (settled && !wasSettled.current) {
      // Just settled after a resume — ask for a fresh reading rather than
      // trusting whatever was reported while asleep.
      NetInfo.refresh()
        .then(state => setReported(isDefinitelyOffline(state)))
        .catch(() => {});
    }
    wasSettled.current = settled;
  }, [settled]);

  useEffect(() => {
    if (settled) setOffline(reported);
  }, [settled, reported]);

  return offline;
}
