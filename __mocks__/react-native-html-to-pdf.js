/**
 * Manual Jest mock — the real package's main entry (lib/module/index.js) is
 * ESM, outside this project's app-project transformIgnorePatterns
 * allowlist, and wraps a native TurboModule that doesn't exist under Jest.
 */
module.exports = {
  generatePDF: jest.fn(() => Promise.resolve({ filePath: '/tmp/fake-receipt.pdf' })),
};
