import { Pressable, StyleSheet, View } from 'react-native';
import { periodKeyLabel, type PeriodKey } from '@domain/dates';
import { formatINR, type Paise } from '@domain/money';
import { shareLabel } from '@domain/rent/splitBill';
import { useTheme } from '@ui/ThemeProvider';
import { Icon } from '@ui/components/Icon';
import { ThemedText } from '@ui/components/ThemedText';

export interface SplitTenantRow {
  tenancyId: string;
  title: string;
  selected: boolean;
  /** This tenant's share when selected and an amount is entered. */
  sharePaise?: Paise;
}

interface Props {
  properties: readonly { id: string; name: string }[];
  propertyId: string | undefined;
  onPropertyChange: (id: string) => void;
  months: readonly PeriodKey[];
  monthKey: PeriodKey;
  onMonthChange: (key: PeriodKey) => void;
  rows: readonly SplitTenantRow[];
  onToggle: (tenancyId: string) => void;
  shares: readonly Paise[];
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.colors.primary : theme.colors.surface,
          borderColor: selected ? theme.colors.primary : theme.colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <ThemedText variant="label" style={{ color: selected ? theme.colors.onPrimary : theme.colors.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** The "Split with tenants" part of Add expense: which property, which
 *  month's rent the shares go on, and which tenants share the bill. */
export function SplitWithTenants({
  properties,
  propertyId,
  onPropertyChange,
  months,
  monthKey,
  onMonthChange,
  rows,
  onToggle,
  shares,
}: Props) {
  const theme = useTheme();
  const selectedCount = rows.filter(r => r.selected).length;

  return (
    <View style={{ marginTop: theme.spacing.sm }}>
      <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
        The full bill stays your expense. Each tenant&apos;s share is added to their rent, so it shows in their
        ledger, receipts and reminders.
      </ThemedText>

      {properties.length > 1 ? (
        <>
          <ThemedText variant="label" style={{ marginBottom: theme.spacing.xs }}>
            Property
          </ThemedText>
          <View style={[styles.chipRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
            {properties.map(p => (
              <Chip key={p.id} label={p.name} selected={p.id === propertyId} onPress={() => onPropertyChange(p.id)} />
            ))}
          </View>
        </>
      ) : null}

      <ThemedText variant="label" style={{ marginBottom: theme.spacing.xs }}>
        Add to rent of
      </ThemedText>
      <View style={[styles.chipRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
        {months.map(m => (
          <Chip key={m} label={periodKeyLabel(m)} selected={m === monthKey} onPress={() => onMonthChange(m)} />
        ))}
      </View>

      <ThemedText variant="label" style={{ marginBottom: theme.spacing.xs }}>
        Tenants
      </ThemedText>
      {rows.length === 0 ? (
        <ThemedText variant="muted">{`No tenants rent here in ${periodKeyLabel(monthKey)}.`}</ThemedText>
      ) : (
        rows.map(r => (
          <Pressable
            key={r.tenancyId}
            onPress={() => onToggle(r.tenancyId)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: r.selected }}
            accessibilityLabel={r.title}
            style={({ pressed }) => [styles.tenantRow, { paddingVertical: theme.spacing.xs, opacity: pressed ? 0.7 : 1 }]}
          >
            <Icon
              name={r.selected ? 'checkBox' : 'checkBoxBlank'}
              size={22}
              color={r.selected ? theme.colors.primary : theme.colors.textMuted}
            />
            <ThemedText variant="body" style={styles.flex}>
              {r.title}
            </ThemedText>
            {r.sharePaise !== undefined ? <ThemedText variant="muted">{formatINR(r.sharePaise)}</ThemedText> : null}
          </Pressable>
        ))
      )}

      {rows.length > 0 ? (
        <ThemedText variant="body" style={{ marginTop: theme.spacing.sm }}>
          {selectedCount === 0
            ? 'Choose at least one tenant.'
            : shares.length > 0 && shares.some(s => s > 0)
              ? `${shareLabel(shares)} · ${selectedCount} tenant${selectedCount === 1 ? '' : 's'}`
              : `${selectedCount} tenant${selectedCount === 1 ? '' : 's'}`}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  tenantRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
});
