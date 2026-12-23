import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme, useThemeOverride } from '../ThemeProvider';
import type { ThemeOverride } from '../theme';
import { ThemedText } from './ThemedText';
import { useT, type StringKey } from '@i18n';

const OPTIONS: ReadonlyArray<{ value: ThemeOverride; label: StringKey }> = [
  { value: 'system', label: 'theme.system' },
  { value: 'light', label: 'theme.light' },
  { value: 'dark', label: 'theme.dark' },
];

export function ThemeToggle() {
  const theme = useTheme();
  const { override, setOverride } = useThemeOverride();
  const t = useT();

  return (
    <View style={[styles.row, { borderColor: theme.colors.border }]}>
      {OPTIONS.map(opt => {
        const active = opt.value === override;
        const segmentStyle = [styles.segment, { backgroundColor: active ? theme.colors.primary : 'transparent' }];
        const labelStyle = { color: active ? theme.colors.onPrimary : theme.colors.textMuted };
        return (
          <Pressable key={opt.value} onPress={() => setOverride(opt.value)} style={segmentStyle}>
            <ThemedText variant="label" style={labelStyle}>
              {t(opt.label)}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, overflow: 'hidden' },
  segment: { paddingVertical: 6, paddingHorizontal: 10 },
});
