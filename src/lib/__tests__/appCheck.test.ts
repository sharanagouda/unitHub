type Dev = { __DEV__: boolean };
type AppCheckMock = {
  initializeAppCheck: jest.Mock;
  ReactNativeFirebaseAppCheckProvider: jest.Mock;
};

/** Fresh module registry per test — appCheck.ts keeps a module-level
 *  "started" flag — with the mock taken from that same registry. */
function loadFresh() {
  let mod!: typeof import('../appCheck');
  let appCheck!: AppCheckMock;
  jest.isolateModules(() => {
    mod = require('../appCheck');
    appCheck = require('@react-native-firebase/app-check');
  });
  return { ...mod, appCheck };
}

describe('initAppCheckInRelease', () => {
  const original = (globalThis as unknown as Dev).__DEV__;
  afterEach(() => {
    (globalThis as unknown as Dev).__DEV__ = original;
  });

  it('does nothing in a __DEV__ build (the emulators never check App Check)', () => {
    (globalThis as unknown as Dev).__DEV__ = true;
    const { initAppCheckInRelease, appCheck } = loadFresh();
    initAppCheckInRelease();
    expect(appCheck.initializeAppCheck).not.toHaveBeenCalled();
  });

  it('uses App Attest (DeviceCheck fallback) and Play Integrity in a release build, once', () => {
    (globalThis as unknown as Dev).__DEV__ = false;
    const { initAppCheckInRelease, appCheck } = loadFresh();
    initAppCheckInRelease();
    initAppCheckInRelease();

    expect(appCheck.initializeAppCheck).toHaveBeenCalledTimes(1);
    expect(appCheck.initializeAppCheck).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ isTokenAutoRefreshEnabled: true }),
    );
    const provider = appCheck.ReactNativeFirebaseAppCheckProvider.mock.results[0]?.value as { configure: jest.Mock };
    expect(provider.configure).toHaveBeenCalledWith({
      android: { provider: 'playIntegrity' },
      apple: { provider: 'appAttestWithDeviceCheckFallback' },
    });
  });
});
