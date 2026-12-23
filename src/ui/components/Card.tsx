import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '../ThemeProvider';

const DARK_SHADOW_OPACITY = 0.4;
const LIGHT_SHADOW_OPACITY = 0.08;

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          padding: theme.spacing.md,
          marginBottom: theme.spacing.md,
          // Dark surfaces already sit lighter than the background, so a
          // strong shadow would just muddy them — same opacity split
          // ListRow's card styling below reuses.
          shadowOpacity: theme.mode === 'dark' ? DARK_SHADOW_OPACITY : LIGHT_SHADOW_OPACITY,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4,
    elevation: 2,
  },
});
