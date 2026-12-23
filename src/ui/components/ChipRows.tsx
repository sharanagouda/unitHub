import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '../ThemeProvider';

interface Props<T> {
  items: readonly T[];
  /** Number of rows; items fill row 1 first, then row 2, … and the whole block scrolls sideways. */
  rows: number;
  renderItem: (item: T) => ReactNode;
}

/** Chips in a fixed number of rows that scroll horizontally, so a long list stays a few lines tall. */
export function ChipRows<T>({ items, rows, renderItem }: Props<T>) {
  const theme = useTheme();
  const perRow = Math.ceil(items.length / rows);
  const lines = Array.from({ length: rows }, (_, i) => items.slice(i * perRow, (i + 1) * perRow)).filter(
    line => line.length > 0,
  );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup">
      <View style={{ gap: theme.spacing.sm }}>
        {lines.map((line, i) => (
          <View key={i} style={[styles.row, { gap: theme.spacing.sm }]}>
            {line.map(renderItem)}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
});
