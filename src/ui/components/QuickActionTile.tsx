import { Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../ThemeProvider';
import { ThemedText } from './ThemedText';

interface Props {
  label: string;
  onPress: () => void;
}

/** A single tile in the dashboard's Quick Actions grid. Only one caller
 *  exists today ("Add tenant") — others (Add Rent, Add Repair, List
 *  Vacancy) are intentionally not stubbed until their screens exist. */
export function QuickActionTile({ label, onPress }: Props) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <ThemedText variant="body" style={{ color: theme.colors.primary, fontWeight: theme.fontWeight.semibold }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, alignItems: 'flex-start' },
});
