import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

/** Makes every NetInfo subscriber hear "definitely offline" straight away —
 *  OfflineBanner only shows cached data as offline when the device really
 *  is (lib/netStatus.ts). */
export function mockDeviceOffline(): void {
  jest.mocked(NetInfo.addEventListener).mockImplementation(cb => {
    (cb as (s: NetInfoState) => void)({ isConnected: false, isInternetReachable: false } as NetInfoState);
    return jest.fn();
  });
}
