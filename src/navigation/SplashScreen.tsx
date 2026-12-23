import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StatusBar, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@ui/ThemeProvider';
import { lightColors } from '@ui/tokens/colors';
import { Icon } from '@ui/components/Icon';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';

const DOT_COUNT = 3;
/** Always the brand green, in light and dark mode alike: it must match the
 *  native launch window (android `splash_background`) exactly, or the
 *  background visibly jumps colour at the native → JS hand-off. */
const BRAND = lightColors.primary;
const ON_BRAND = lightColors.onPrimary;

/**
 * The branded screen shown from launch until the app knows who's signed in
 * and what they are (RootNavigator: auth resolving + account bootstrap) —
 * one continuous splash rather than a splash followed by a plain
 * "Setting up…" message.
 *
 * Its background is the same brand green as the native launch window
 * (android `splash_background`, iOS LaunchScreen.storyboard), so the
 * hand-off from native to JS doesn't flash. It also appears fully drawn —
 * no fade-in — since Android 12+ has just shown its own system splash, and
 * fading in from invisible made the icon blink out and back. Built from plain Views and
 * Animated — no SVG/gradient dependency. Honors the OS "reduce motion"
 * setting by skipping the looping animations.
 */
/** Dots hold still at this opacity when the OS asks to reduce motion. */
const STILL_DOT_OPACITY = 0.8;

export function SplashScreen() {
  const theme = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const [reduceMotion, setReduceMotion] = useState(false);

  const breathe = useRef(new Animated.Value(0)).current;
  const dots = useRef(Array.from({ length: DOT_COUNT }, () => new Animated.Value(0))).current;

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => !cancelled && setReduceMotion(v))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) return;

    const breatheLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const dotsLoop = Animated.loop(
      Animated.stagger(
        160,
        dots.map(d =>
          Animated.sequence([
            Animated.timing(d, { toValue: 1, duration: 320, useNativeDriver: true }),
            Animated.timing(d, { toValue: 0, duration: 320, useNativeDriver: true }),
          ]),
        ),
      ),
    );
    breatheLoop.start();
    dotsLoop.start();
    return () => {
      breatheLoop.stop();
      dotsLoop.stop();
    };
  }, [breathe, dots, reduceMotion]);

  const onPrimary = ON_BRAND;
  const tileScale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });
  const version = (require('../../package.json') as { version: string }).version;

  return (
    <View
      style={[styles.container, { backgroundColor: BRAND }]}
      accessibilityRole="progressbar"
      accessibilityLabel={t('app.loading')}
    >
      <StatusBar barStyle="light-content" />

      {/* Decorative depth: two large, faint circles bleeding off-screen. */}
      <View pointerEvents="none" style={[styles.blob, styles.blobTop, { backgroundColor: onPrimary }]} />
      <View pointerEvents="none" style={[styles.blob, styles.blobBottom, { backgroundColor: onPrimary }]} />

      <View style={styles.center}>
        <Animated.View style={[styles.halo, { backgroundColor: onPrimary, transform: [{ scale: tileScale }] }]} />
        <Animated.View style={[styles.tile, { backgroundColor: onPrimary, transform: [{ scale: tileScale }] }]}>
          <Icon name="units" size={48} color={BRAND} />
        </Animated.View>

        <ThemedText style={{ ...styles.wordmark, color: onPrimary, fontWeight: theme.fontWeight.bold }}>
          UnitHub
        </ThemedText>
        <ThemedText variant="body" style={{ ...styles.tagline, color: onPrimary }}>
          Rent, repairs and tenants — in one place
        </ThemedText>

        <View style={styles.dots}>
          {dots.map((d, i) => (
            <Animated.View
              key={i}
              style={[
                styles.dot,
                {
                  backgroundColor: onPrimary,
                  opacity: reduceMotion ? STILL_DOT_OPACITY : d.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
                  transform: [{ scale: d.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }) }],
                },
              ]}
            />
          ))}
        </View>
      </View>

      <View style={[styles.footer, { bottom: insets.bottom + theme.spacing.xl }]}>
        <ThemedText variant="label" style={{ ...styles.footerText, color: onPrimary }}>
          {`v${version}`}
        </ThemedText>
      </View>
    </View>
  );
}

const TILE = 96;

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  blob: { position: 'absolute', width: 360, height: 360, borderRadius: 180, opacity: 0.07 },
  blobTop: { top: -140, right: -120 },
  blobBottom: { bottom: -160, left: -140 },
  center: { alignItems: 'center', paddingHorizontal: 32 },
  halo: {
    position: 'absolute',
    top: -14,
    width: TILE + 28,
    height: TILE + 28,
    borderRadius: (TILE + 28) / 3,
    opacity: 0.15,
  },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: TILE / 3.2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  wordmark: { fontSize: 36, letterSpacing: 0.5, marginTop: 28 },
  tagline: { opacity: 0.85, marginTop: 6, textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 8, marginTop: 36 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  footer: { position: 'absolute', alignItems: 'center' },
  footerText: { opacity: 0.6 },
});
