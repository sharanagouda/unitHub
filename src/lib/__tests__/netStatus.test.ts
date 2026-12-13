import { isDefinitelyOffline } from '../netStatus';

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
