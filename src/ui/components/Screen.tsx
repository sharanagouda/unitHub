import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../ThemeProvider';

/**
 * A themed full-bleed container. Screens that need scrolling bring their own
 * ScrollView inside this — kept deliberately dumb.
 *
 * Inside the bottom tabs no bottom padding is added (the tab bar covers the
 * gesture bar). Otherwise, only the bottom/left/right safe-area insets are applied — not
 * top. Every screen in the normal app renders under a native-stack header,
 * which already accounts for the top inset (status bar / notch); adding it
 * again here would double that gap. Bottom matters on its own: without it,
 * content (a bottom-anchored button, the last row of a list) can sit under
 * the home indicator / gesture bar, which the header never protects
 * against.
 *
 * Pass `topInset` for the handful of screens RootNavigator renders directly
 * with no stack/header above them at all (RoleSelectScreen,
 * RecoverAccountScreen, SetRecoveryScreen's mandatory bootstrap path,
 * CenteredMessage) — without it, their own title text collides with the
 * status bar / notch instead of sitting below it.
 *
 * `KeyboardAvoidingView` wraps every screen here, not just the ones that
 * currently have a text field — so a form added later doesn't need to
 * remember this. iOS-only: on Android the app is edge-to-edge, where the
 * window isn't resized for the keyboard at all; forms there get their room
 * from KeyboardAwareScrollView instead (which also scrolls the focused
 * field into view on both platforms).
 */
/** The Screen's own top/bottom padding, so a scroll view inside it can
 *  extend over that padding (see ScreenScrollView) — otherwise scrolled
 *  content vanishes a margin's width short of the header or bottom bar. */
export const ScreenPaddingContext = createContext<{ top: number; bottom: number }>({ top: 0, bottom: 0 });

export function Screen({ children, topInset = false }: { children: ReactNode; topInset?: boolean }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // Inside a tab navigator the tab bar already sits over the gesture bar —
  // bottom padding here would just leave a blank strip above the tabs and
  // clip scrolling content short of them.
  const inTabs = useContext(BottomTabBarHeightContext) !== undefined;
  const style = {
    backgroundColor: theme.colors.background,
    paddingTop: topInset ? Math.max(insets.top, theme.sizes.screenMargin) : theme.sizes.screenMargin,
    paddingBottom: inTabs ? 0 : Math.max(insets.bottom, theme.sizes.screenMargin),
    paddingLeft: Math.max(insets.left, theme.sizes.screenMargin),
    paddingRight: Math.max(insets.right, theme.sizes.screenMargin),
  };
  const padding = useMemo(() => ({ top: style.paddingTop, bottom: style.paddingBottom }), [style.paddingTop, style.paddingBottom]);
  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.container, style]}>
        <ScreenPaddingContext.Provider value={padding}>{children}</ScreenPaddingContext.Provider>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
