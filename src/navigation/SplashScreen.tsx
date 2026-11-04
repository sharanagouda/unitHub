import { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, StyleSheet, View } from 'react-native';
import { useTheme } from '@ui/ThemeProvider';
import { Icon } from '@ui/components/Icon';
import { ThemedText } from '@ui/components/ThemedText';

/**
 * Shown only while `useAuthUser` resolves its first `onAuthStateChanged`
 * callback — a few hundred ms at most, but a plain "Loading…" string there
 * read as broken rather than branded.
 *
 * Deliberately JS-rendered, not a native launch-screen (Xcode asset
 * catalog / Android `windowBackground`): there's no logo artwork yet. A
 * true native splash is still a follow-up once there's real artwork —
 * this round only upgrades the JS-rendered placeholder's own visual
 * design (a mark + wordmark + tagline instead of a bare spinner), since
 * that's deliverable without needing any new asset.
 */
export function SplashScreen() {
  const theme = useTheme();
  const fade = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 420, useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: 420, useNativeDriver: true }),
    ]).start();
  }, [fade, scale]);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.primary }]}>
      <Animated.View style={[styles.content, { opacity: fade, transform: [{ scale }] }]}>
        <View style={[styles.mark, { backgroundColor: theme.colors.onPrimary }]}>
          <Icon name="units" size={40} color={theme.colors.primary} />
        </View>
        <ThemedText
          variant="title"
          style={{ color: theme.colors.onPrimary, fontSize: theme.fontSize.xxl, marginTop: theme.spacing.lg }}
        >
          UnitHub
        </ThemedText>
        <ThemedText
          variant="body"
          style={{ color: theme.colors.onPrimary, opacity: 0.85, marginTop: theme.spacing.xs }}
        >
          Rent, repairs and tenants — in one place
        </ThemedText>
        <ActivityIndicator color={theme.colors.onPrimary} style={{ marginTop: theme.spacing.xxl }} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { alignItems: 'center' },
  mark: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
