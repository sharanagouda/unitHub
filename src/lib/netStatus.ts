import { useEffect, useState } from 'react';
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

/** Live "is the device definitely offline" — false until NetInfo says otherwise. */
export function useDeviceOffline(): boolean {
  const [offline, setOffline] = useState(false);
  useEffect(() => NetInfo.addEventListener(state => setOffline(isDefinitelyOffline(state))), []);
  return offline;
}
