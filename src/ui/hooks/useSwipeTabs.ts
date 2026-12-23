/**
 * Swipeable tabs on react-native-pager-view (same approach as StockTrader).
 *
 * - activeTab: the tab on screen, updated when a swipe settles
 * - switchTab: for tab-button presses; animates the pager, which then
 *   reports the new page through onPageSelected
 * - pagerProps: spread onto <PagerView>
 * - pagerRef: MUST be passed as ref={pagerRef}
 *
 * The native pager binds pages to indices at mount: if the tab set can
 * change, give the pager a key derived from it so it remounts.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import type PagerView from 'react-native-pager-view';

export function useSwipeTabs<T extends string>(tabs: readonly T[], initial: T) {
  const [activeTab, setActiveTab] = useState<T>(initial);
  const pagerRef = useRef<PagerView>(null);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const onPageSelected = useCallback((e: { nativeEvent: { position: number } }) => {
    const tab = tabsRef.current[e.nativeEvent.position];
    if (tab !== undefined) setActiveTab(tab);
  }, []);

  const switchTab = useCallback((tab: T) => {
    const idx = tabsRef.current.indexOf(tab);
    if (idx >= 0) pagerRef.current?.setPage(idx);
  }, []);

  const initialPage = Math.max(0, tabs.indexOf(initial));
  const pagerProps = useMemo(
    () => ({ style: { flex: 1 } as const, initialPage, onPageSelected, overdrag: false, scrollEnabled: true, offscreenPageLimit: 1 }),
    [onPageSelected, initialPage],
  );

  return { activeTab, switchTab, pagerProps, pagerRef };
}
