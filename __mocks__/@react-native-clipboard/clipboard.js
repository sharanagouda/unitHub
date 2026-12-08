/**
 * Re-exports the library's own official Jest mock
 * (node_modules/@react-native-clipboard/clipboard/jest/clipboard-mock.js) —
 * same reasoning as every other manual mock in this directory: the real
 * module falls back to a native TurboModule that doesn't exist in a Jest
 * run.
 */
module.exports = require('@react-native-clipboard/clipboard/jest/clipboard-mock');
