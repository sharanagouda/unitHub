import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../ThemeProvider';

/**
 * A themed full-bleed container. Screens that need scrolling bring their own
 * ScrollView inside this — kept deliberately dumb.
 *
 * Only the bottom/left/right safe-area insets are applied here — not top.
 * Every screen in the app renders under a native-stack header, which already
 * accounts for the top inset (status bar / notch); adding it again here
 * would double that gap. Bottom matters on its own: without it, content (a
 * bottom-anchored button, the last row of a list) can sit under the home
 * indicator / gesture bar, which the header never protects against.
 *
 * `KeyboardAvoidingView` wraps every screen here, not just the ones that
 * currently have a text field — so a form added later doesn't need to
 * remember this. iOS-only: Android already resizes the window itself
 * (`android:windowSoftInputMode="adjustResize"` in AndroidManifest.xml), so
 * a second adjustment here would just double the gap, the same reason the
 * top inset is skipped above.
 */
export function Screen({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const style = {
    backgroundColor: theme.colors.background,
    paddingTop: theme.sizes.screenMargin,
    paddingBottom: Math.max(insets.bottom, theme.sizes.screenMargin),
    paddingLeft: Math.max(insets.left, theme.sizes.screenMargin),
    paddingRight: Math.max(insets.right, theme.sizes.screenMargin),
  };
  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.container, style]}>{children}</View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
