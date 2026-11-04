/**
 * Re-exports the library's own official Jest mock
 * (node_modules/@react-native-community/netinfo/jest/netinfo-mock.js) —
 * same reasoning as every other manual mock in this directory: the real
 * module falls back to a native TurboModule that doesn't exist in a Jest
 * run. `addEventListener` here is a bare jest.fn() that never invokes its
 * callback on its own — tests drive it explicitly via
 * `jest.mocked(NetInfo.addEventListener).mockImplementation(...)`.
 */
module.exports = require('@react-native-community/netinfo/jest/netinfo-mock');
