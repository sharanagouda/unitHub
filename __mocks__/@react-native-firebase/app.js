/** Manual Jest mock — see auth.js in this directory for why. */
module.exports = {
  getApp: jest.fn(() => ({ name: '[DEFAULT]' })),
};
