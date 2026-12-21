/**
 * Manual Jest mock — native module, nothing to run under Jest. Returns a
 * fake resized file; tests override per-case with mockResolvedValueOnce.
 */
module.exports = {
  __esModule: true,
  default: {
    createResizedImage: jest.fn((uri, width) =>
      Promise.resolve({ uri: `${uri}-resized-${width}`, path: '', name: 'resized.jpg', size: 0, width, height: width }),
    ),
  },
};
