/**
 * Manual Jest mock. Native module, no JS-only fallback under Jest. Exported
 * as a plain object, not `{ default: {...} }` — Babel's CJS interop treats
 * a non-`__esModule`-flagged module.exports as the default export itself,
 * so `import RNShare from 'react-native-share'` resolves straight to this.
 */
module.exports = {
  open: jest.fn(() => Promise.resolve({ success: true })),
};
