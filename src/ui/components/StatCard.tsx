import { StyleSheet } from 'react-native';
import { useTheme } from '../ThemeProvider';
import { Card } from './Card';
import { ThemedText } from './ThemedText';

interface Props {
  label: string;
  value: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
}

/** A single number with a label, meant to sit in a row of 2–3 — takes
 *  `flex: 1` itself so a plain `flexDirection: 'row'` row of these spaces
 *  evenly without each caller repeating that. */
export function StatCard({ label, value, tone = 'default' }: Props) {
  const theme = useTheme();
  const valueColor =
    tone === 'success'
      ? theme.colors.success
      : tone === 'warning'
        ? theme.colors.warning
        : tone === 'danger'
          ? theme.colors.danger
          : theme.colors.text;

  return (
    <Card style={styles.card}>
      <ThemedText variant="muted" numberOfLines={1}>
        {label}
      </ThemedText>
      <ThemedText
        variant="title"
        style={{ color: valueColor, marginTop: theme.spacing.xs }}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
      >
        {value}
      </ThemedText>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, marginBottom: 0 },
});
