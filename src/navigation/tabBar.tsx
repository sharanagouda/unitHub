import { StyleSheet, View } from 'react-native';
import type { BottomTabNavigationOptions } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@ui/ThemeProvider';
import { Icon, type IconName } from '@ui/components/Icon';

/** Tab icon with a soft pill behind it when selected (follows the theme). */
export function tabIcon(name: IconName) {
  function TabIcon({ color, focused }: { color: string; focused: boolean; size: number }) {
    const theme = useTheme();
    return (
      <View style={[styles.pill, focused ? { backgroundColor: `${theme.colors.primary}22` } : null]}>
        <Icon name={name} size={22} color={color} />
      </View>
    );
  }
  return TabIcon;
}

/**
 * Bottom tab bar styling shared by OwnerTabs and TenantTabs — colours come
 * from the active light/dark theme (same approach as the stocktrader app's
 * tab bar), and its height grows with the gesture-bar inset since the app is
 * edge-to-edge on Android.
 */
export function useTabBarOptions(): BottomTabNavigationOptions {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = insets.bottom > 0 ? insets.bottom : 6;
  return {
    headerShown: false,
    tabBarActiveTintColor: theme.colors.primary,
    tabBarInactiveTintColor: theme.colors.textMuted,
    tabBarStyle: {
      backgroundColor: theme.colors.surface,
      borderTopColor: theme.colors.border,
      borderTopWidth: StyleSheet.hairlineWidth,
      paddingTop: 6,
      paddingBottom: bottom,
      height: 60 + bottom,
    },
    tabBarLabelStyle: { fontSize: theme.fontSize.xs, fontWeight: theme.fontWeight.semibold },
  };
}

const styles = StyleSheet.create({
  pill: { width: 52, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
