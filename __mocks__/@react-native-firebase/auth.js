/**
 * Manual Jest mock. The real package's modular API falls back to the
 * firebase-js-sdk (ESM, a long transitive dependency chain) whenever the
 * native TurboModule isn't present — true in any Jest run — which is
 * impractical to transform and pointless to execute for real in a test. See
 * jest.config.js's `app` project.
 */
module.exports = {
  getAuth: jest.fn(() => ({ currentUser: null })),
  onAuthStateChanged: jest.fn((_auth, callback) => {
    callback(null);
    return () => {};
  }),
  signInWithPhoneNumber: jest.fn(() => Promise.resolve({ confirm: jest.fn() })),
  signInAnonymously: jest.fn(() => Promise.resolve({ user: { uid: 'anon-user' } })),
  signInWithCustomToken: jest.fn(() => Promise.resolve({ user: { uid: 'custom-token-user' } })),
  signOut: jest.fn(() => Promise.resolve()),
  deleteUser: jest.fn(() => Promise.resolve()),
  reauthenticateWithCredential: jest.fn(() => Promise.resolve({ user: { uid: 'email-user' } })),
  linkWithCredential: jest.fn(() => Promise.resolve({ user: { uid: 'anon-user' } })),
  signInWithEmailAndPassword: jest.fn(() => Promise.resolve({ user: { uid: 'email-user' } })),
  sendPasswordResetEmail: jest.fn(() => Promise.resolve()),
  EmailAuthProvider: { credential: jest.fn((email, password) => ({ providerId: 'password', email, password })) },
  connectAuthEmulator: jest.fn(),
};
