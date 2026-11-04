import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../ThemeProvider';
import { ThemedText } from './ThemedText';

/** How long `visible` must stay true before the banner actually shows. */
const SHOW_DELAY_MS = 400;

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
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!visible) {
      setShown(false);
      return;
    }
    const timer = setTimeout(() => setShown(true), SHOW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!shown) return null;
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        { backgroundColor: theme.colors.warning, padding: theme.spacing.sm, marginBottom: theme.spacing.md },
      ]}
    >
      <ThemedText variant="label" style={{ color: theme.colors.onWarning }}>
        You're offline — showing saved data. It will update when you reconnect.
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: 8 },
});
