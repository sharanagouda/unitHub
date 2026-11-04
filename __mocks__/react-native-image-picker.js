/**
 * Manual Jest mock. The real package's main/react-native entry is raw,
 * uncompiled src — no built JS at all — which falls outside this project's
 * app-project transformIgnorePatterns allowlist (see jest.config.js), and
 * it's backed by a native TurboModule that doesn't exist under Jest
 * regardless. Defaults to "cancelled"; component tests override per-case
 * with jest.mocked(launchImageLibrary).mockResolvedValueOnce({...}).
 */
module.exports = {
  launchCamera: jest.fn(() => Promise.resolve({ didCancel: true })),
  launchImageLibrary: jest.fn(() => Promise.resolve({ didCancel: true })),
};
