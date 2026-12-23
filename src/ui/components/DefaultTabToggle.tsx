import { Pressable, StyleSheet, View } from 'react-native';
import { useMMKVString } from 'react-native-mmkv';
import { useTheme } from '../ThemeProvider';
import { ThemedText } from './ThemedText';
import { useT, type StringKey } from '@i18n';

const DEFAULT_TAB_KEY = 'unithub.tenantDefaultTab';

export type TenantDefaultTab = 'Home' | 'Expenses';

function isTenantDefaultTab(value: string | undefined): value is TenantDefaultTab {
  return value === 'Home' || value === 'Expenses';
}

/** Which tab the tenant's app opens on — read directly via useMMKVString in
 *  both this toggle and TenantTabs.tsx's initialRouteName, same storage
 *  mechanism as theme (ThemeProvider.tsx), but no Context provider needed:
 *  unlike theme, this value is only ever read in those two places. */
export function useTenantDefaultTab(): TenantDefaultTab {
  const [stored] = useMMKVString(DEFAULT_TAB_KEY);
  return isTenantDefaultTab(stored) ? stored : 'Home';
}

const OPTIONS: ReadonlyArray<{ value: TenantDefaultTab; label: StringKey }> = [
  { value: 'Home', label: 'tabs.home' },
  { value: 'Expenses', label: 'tabs.expenses' },
];

export function DefaultTabToggle() {
  const theme = useTheme();
  const t = useT();
  const [, setStored] = useMMKVString(DEFAULT_TAB_KEY);
  const current = useTenantDefaultTab();

  return (
    <View style={[styles.row, { borderColor: theme.colors.border }]}>
      {OPTIONS.map(opt => {
        const active = opt.value === current;
        const segmentStyle = [styles.segment, { backgroundColor: active ? theme.colors.primary : 'transparent' }];
        const labelStyle = { color: active ? theme.colors.onPrimary : theme.colors.textMuted };
        return (
          <Pressable key={opt.value} onPress={() => setStored(opt.value)} style={segmentStyle}>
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
