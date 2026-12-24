import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../ThemeProvider';
import { ThemedText } from './ThemedText';

interface Props<T extends string> {
  tabs: readonly T[];
  active: T;
  label: (tab: T) => string;
  onSelect: (tab: T) => void;
}

/**
 * The top bar of a screen whose pages swipe sideways (useSwipeTabs), drawn
 * under the status bar in place of a stack header: the owner's
 * "Expenses | Issues" and the tenant's "Expenses | Notes".
 */
export function SwipeTabBar<T extends string>({ tabs, active, label, onSelect }: Props<T>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.tabBar,
        { paddingTop: insets.top, backgroundColor: theme.colors.surface, borderBottomColor: theme.colors.border },
      ]}
    >
      {tabs.map(s => {
        const selected = s === active;
        return (
          <Pressable
            key={s}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onSelect(s)}
            style={[styles.tab, selected && { borderBottomColor: theme.colors.primary }]}
          >
            <ThemedText variant="subtitle" style={{ color: selected ? theme.colors.primary : theme.colors.textMuted }}>
              {label(s)}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
});
