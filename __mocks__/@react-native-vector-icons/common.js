// Mocks the entire common library so there are no native font/module
// loading errors under Jest — per @react-native-vector-icons/common's own
// README testing guidance.
module.exports = {
  createIconSet: () => 'Icon',
};
