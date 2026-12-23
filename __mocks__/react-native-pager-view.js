// Not a bare View: setPage() and onPageSelected are where tab-index bugs
// live, so the mock implements both (ported from StockTrader's jest setup).
// Every page renders eagerly.
const React = require('react');
const { View } = require('react-native');

const PagerViewMock = React.forwardRef((props, ref) => {
  const { children, onPageSelected, initialPage = 0, ...rest } = props;
  const pageRef = React.useRef(initialPage);

  // The native pager binds pages to indices at mount; a changed child set
  // without a remount puts pages under the wrong tab. Assert the invariant.
  const mountedCount = React.useRef(null);
  const count = React.Children.count(children);
  if (mountedCount.current === null) {
    mountedCount.current = count;
  } else if (mountedCount.current !== count) {
    throw new Error(
      `PagerView child count changed from ${mountedCount.current} to ${count} without remounting. ` +
        'Give the pager a key derived from the tab set.',
    );
  }

  const go = index => {
    if (index < 0 || index >= React.Children.count(children)) return; // native ignores out-of-range
    pageRef.current = index;
    onPageSelected?.({ nativeEvent: { position: index } });
  };
  React.useImperativeHandle(ref, () => ({ setPage: go, setPageWithoutAnimation: go, setScrollEnabled: () => {} }));

  // onPageSelected stays on the View so a test can drive a swipe.
  return React.createElement(View, { ...rest, onPageSelected }, children);
});
PagerViewMock.displayName = 'PagerViewMock';

module.exports = { __esModule: true, default: PagerViewMock };
