import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAppSettled, useDeviceOffline } from '@lib/netStatus';
import { useTheme } from '../ThemeProvider';
import { ThemedText } from './ThemedText';
import { useT } from '@i18n';

/** How long `visible` must stay true, with the device offline, before the banner shows. */
const SHOW_DELAY_MS = 400;
/** Cached data this old is worth flagging even while the device reports a
 *  network — e.g. a captive portal, or Firestore itself unreachable. */
const STALE_WHILE_ONLINE_MS = 6000;

/** Shown above data that came from the local cache — the device is offline,
 *  so amounts may be out of date until it reconnects. Renders nothing
 *  otherwise, so callers can mount it unconditionally.
 *
 * Firestore's first snapshot on a fresh subscription (e.g. right after
 * navigating to a new screen) is routinely served `fromCache: true` even
 * while fully online, with the server-confirmed snapshot arriving a moment
 * later — without this delay, `visible` flips true then false fast enough
 * to read as a flash of "You're offline" on every navigation. Debouncing
 * means a momentary flip never shows anything; a genuine offline stretch
 * still shows the banner, just ~400ms later than before. */
export function OfflineBanner({ visible }: { visible: boolean }) {
  const theme = useTheme();
  const t = useT();
  const deviceOffline = useDeviceOffline();
  // Backgrounded or just resumed: Firestore is reconnecting and every
  // snapshot is fromCache for a moment — never the time to cry "offline".
  const settled = useAppSettled();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!visible || !settled) {
      setShown(false);
      return;
    }
    // A cold start's first server round trip (auth, App Check, a new
    // connection to the region) can easily take over a second, during
    // which every snapshot is fromCache — so on a connected device, wait
    // far longer before calling the data stale.
    const timer = setTimeout(() => setShown(true), deviceOffline ? SHOW_DELAY_MS : STALE_WHILE_ONLINE_MS);
    return () => clearTimeout(timer);
  }, [visible, deviceOffline, settled]);

  if (!shown) return null;
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        { backgroundColor: theme.colors.warning, padding: theme.spacing.sm, marginBottom: theme.sizes.screenMargin },
      ]}
    >
      <ThemedText variant="label" style={{ color: theme.colors.onWarning }}>
        {t('offline.banner')}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: 8 },
});
