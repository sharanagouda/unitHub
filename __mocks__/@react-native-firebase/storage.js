/**
 * Manual Jest mock — same reasoning as auth.js/firestore.js in this
 * directory: the real modular API falls back to a long ESM dependency
 * chain whenever the native TurboModule isn't present, which is impractical
 * to transform under Jest. See jest.config.js's `app` project.
 */
module.exports = {
  getStorage: jest.fn(() => ({})),
  connectStorageEmulator: jest.fn(),
  ref: jest.fn((_storage, path) => ({ path, fullPath: path })),
  putFile: jest.fn(() => Promise.resolve({ metadata: {} })),
  getDownloadURL: jest.fn(storageRef => Promise.resolve(`https://fake.storage.test/${storageRef.path}`)),
};
