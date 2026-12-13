import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import { isDefinitelyOffline } from '@lib/netStatus';
import { useTheme } from '../ThemeProvider';
import { ThemedText } from './ThemedText';

type Status = 'hidden' | 'offline' | 'back';

const BACK_ONLINE_HOLD_MS = 2000;
const SLIDE_DURATION_MS = 300;
const BANNER_HEIGHT = 28;
/** An offline report must hold this long before the banner shows — NetInfo
 *  can briefly report unreachable while a launch-time reachability check
 *  or a Wi-Fi↔mobile handover settles. */
const OFFLINE_CONFIRM_MS = 1500;

/**
 * A persistent, app-wide strip for real device connectivity — mounted
 * once at the root (App.tsx), so it's visible regardless of which screen
 * is open. Deliberately separate from OfflineBanner, which reflects one
 * screen's own Firestore read (`fromCache`) and can read "offline" even on
 * a connected device while a sync is still catching up — this one answers
 * a different question, "does the device have a network at all."
 */
export function NetworkStatusBanner() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const slideAnim = useRef(new Animated.Value(-BANNER_HEIGHT)).current;
  const wasOffline = useRef(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<Status>('hidden');

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(state => {
      const offline = isDefinitelyOffline(state);

      if (offline) {
        if (hideTimer.current) {
          clearTimeout(hideTimer.current);
          hideTimer.current = null;
        }
        if (wasOffline.current || showTimer.current) return; // already showing / pending
        showTimer.current = setTimeout(() => {
          showTimer.current = null;
          wasOffline.current = true;
          setStatus('offline');
          Animated.timing(slideAnim, {
            toValue: 0,
            duration: SLIDE_DURATION_MS,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }).start();
        }, OFFLINE_CONFIRM_MS);
        return;
      }

      // Online (or not yet known): a pending, unconfirmed offline blip never shows.
      if (showTimer.current) {
        clearTimeout(showTimer.current);
        showTimer.current = null;
      }
      if (wasOffline.current) {
        // Only flash "Back online" after a genuine offline stretch — never
        // on initial mount, when there was nothing to recover from.
        wasOffline.current = false;
        setStatus('back');
        hideTimer.current = setTimeout(() => {
          // A plain setTimeout for the actual unmount, not Animated's own
          // completion callback — Animated schedules its progression via
          // requestAnimationFrame, which doesn't advance together with
          // fake timers in tests, so gating removal on it would leave the
          // banner stuck "back online" forever under jest.useFakeTimers().
          Animated.timing(slideAnim, {
            toValue: -BANNER_HEIGHT,
            duration: SLIDE_DURATION_MS,
            easing: Easing.in(Easing.ease),
            useNativeDriver: true,
          }).start();
          hideTimer.current = setTimeout(() => setStatus('hidden'), SLIDE_DURATION_MS);
        }, BACK_ONLINE_HOLD_MS);
      }
    });

    return () => {
      unsubscribe();
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (showTimer.current) clearTimeout(showTimer.current);
    };
  }, [slideAnim]);

  if (status === 'hidden') return null;

  const backgroundColor = status === 'offline' ? theme.colors.danger : theme.colors.success;
  const textColor = status === 'offline' ? theme.colors.onDanger : theme.colors.onSuccess;
  const message = status === 'offline' ? "No internet connection" : 'Back online';

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.banner,
        { top: insets.top, backgroundColor, transform: [{ translateY: slideAnim }] },
      ]}
    >
      <ThemedText variant="label" style={{ color: textColor }}>
        {message}
      </ThemedText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: BANNER_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
});
