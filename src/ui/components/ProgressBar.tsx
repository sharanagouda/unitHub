import { StyleSheet, View } from 'react-native';
import { useTheme } from '../ThemeProvider';

/** A plain track + fill bar. `fraction` is clamped to 0..1; `color`
 *  defaults to the theme's primary. */
export function ProgressBar({ fraction, color }: { fraction: number; color?: string }) {
  const theme = useTheme();
  const clamped = Math.max(0, Math.min(1, fraction));
  return (
    <View style={[styles.track, { backgroundColor: theme.colors.border }]}>
      <View style={[styles.fill, { backgroundColor: color ?? theme.colors.primary, width: `${clamped * 100}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
