/**
 * Manual Jest mock — see auth.js in this directory for why. Crashlytics is
 * release-only anyway (src/lib/crashReporting.ts no-ops under __DEV__,
 * which Jest sets), so these only need to exist and be inspectable.
 */
module.exports = {
  getCrashlytics: jest.fn(() => ({})),
  log: jest.fn(),
  recordError: jest.fn(),
  setUserId: jest.fn(() => Promise.resolve(null)),
  setAttribute: jest.fn(() => Promise.resolve(null)),
  setCrashlyticsCollectionEnabled: jest.fn(() => Promise.resolve(null)),
};
