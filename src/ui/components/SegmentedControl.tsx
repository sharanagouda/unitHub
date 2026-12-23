import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../ThemeProvider';
import { ThemedText } from './ThemedText';

interface Props<T extends string> {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}

/** Same look as ThemeToggle, for any small set of mutually exclusive choices. */
export function SegmentedControl<T extends string>({ options, value, onChange, disabled }: Props<T>) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderColor: theme.colors.border }]} accessibilityRole="radiogroup">
      {options.map(opt => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => (active ? undefined : onChange(opt.value))}
            style={[styles.segment, active && { backgroundColor: theme.colors.primary }]}
          >
            <ThemedText variant="label" style={{ color: active ? theme.colors.onPrimary : theme.colors.textMuted }}>
              {opt.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // Hug the options instead of stretching to the parent's width.
  row: { flexDirection: 'row', alignSelf: 'flex-start', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, overflow: 'hidden' },
  segment: { paddingVertical: 6, paddingHorizontal: 10 },
});
