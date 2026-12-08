/** Manual Jest mock — see auth.js in this directory for why. */
module.exports = {
  initializeAppCheck: jest.fn(() => ({})),
  ReactNativeFirebaseAppCheckProvider: jest.fn().mockImplementation(() => ({ configure: jest.fn() })),
};
