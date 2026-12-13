import { act, create } from 'react-test-renderer';
import { AppState, type AppStateStatus } from 'react-native';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { isDefinitelyOffline, RESUME_SETTLE_MS, useDeviceOffline } from '../netStatus';

describe('isDefinitelyOffline', () => {
  it.each([
    [{ isConnected: null, isInternetReachable: null }, false],
    [{ isConnected: true, isInternetReachable: null }, false],
    [{ isConnected: true, isInternetReachable: true }, false],
    [{ isConnected: false, isInternetReachable: null }, true],
    [{ isConnected: true, isInternetReachable: false }, true],
    [{ isConnected: false, isInternetReachable: false }, true],
  ])('%j → %s', (state, expected) => {
    expect(isDefinitelyOffline(state)).toBe(expected);
  });
});

describe('useDeviceOffline', () => {
  const ONLINE = { isConnected: true, isInternetReachable: true } as NetInfoState;
  const OFFLINE = { isConnected: false, isInternetReachable: false } as NetInfoState;

  let emitNet: (s: NetInfoState) => void;
  let emitApp: (s: AppStateStatus) => void;
  let seen: boolean[];

  function Probe() {
    seen.push(useDeviceOffline());
    return null;
  }

  beforeEach(() => {
    jest.useFakeTimers();
    seen = [];
    jest.mocked(NetInfo.addEventListener).mockImplementation(cb => {
      emitNet = s => act(() => (cb as (s: NetInfoState) => void)(s));
      return jest.fn();
    });
    jest.mocked(NetInfo.refresh).mockResolvedValue(ONLINE);
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, cb) => {
      emitApp = s => act(() => cb(s));
      return { remove: jest.fn() } as never;
    });
    act(() => {
      create(<Probe />);
    });
  });

  afterEach(() => jest.useRealTimers());

  const last = () => seen[seen.length - 1];

  it('follows NetInfo while the app is in the foreground', () => {
    emitNet(OFFLINE);
    expect(last()).toBe(true);
    emitNet(ONLINE);
    expect(last()).toBe(false);
  });

  it('ignores an offline report while the screen is off, and right after waking', async () => {
    emitApp('background');
    emitNet(OFFLINE); // Android suspends networking with the screen off
    expect(last()).toBe(false);

    emitApp('active');
    expect(last()).toBe(false); // still settling — no flash
    emitNet(ONLINE); // reconnect lands
    await act(async () => {
      jest.advanceTimersByTime(RESUME_SETTLE_MS);
    });
    expect(last()).toBe(false);
    expect(seen).not.toContain(true);
  });

  it('still reports a genuine outage once the app has settled after waking', async () => {
    jest.mocked(NetInfo.refresh).mockResolvedValue(OFFLINE);
    emitApp('background');
    emitApp('active');
    await act(async () => {
      jest.advanceTimersByTime(RESUME_SETTLE_MS);
    });
    expect(last()).toBe(true);
  });
});
