import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { asTenancyId, asUserId } from '@domain/ids';
import { formatCalendarDate, todayIST, toPeriodKey, type CalendarDate } from '@domain/dates';
import { tenancyRentBucket, tenancyRentRow } from '@domain/rent/status';
import { rentPaymentsByOwner, rentPeriodsByOwner, tenanciesByOwner } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { CenteredMessage } from '@navigation/CenteredMessage';
import type { OwnerRentStackParamList } from '@navigation/types';
import { useTheme } from '@ui/ThemeProvider';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { Screen } from '@ui/components/Screen';
import { ThemedText } from '@ui/components/ThemedText';
import { TenancyListView } from '@features/tenancy/TenancyListView';

type Props = NativeStackScreenProps<OwnerRentStackParamList, 'RentList'> & {
  uid: string;
};

type StatusFilter = 'all' | 'paid' | 'partial' | 'pending' | 'ended';
const FILTERS: readonly StatusFilter[] = ['all', 'paid', 'partial', 'pending', 'ended'];
const FILTER_LABEL: Record<StatusFilter, string> = {
  all: 'All',
  paid: 'Paid',
  partial: 'Partial',
  pending: 'Pending',
  ended: 'Ended',
};

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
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

/**
 * The owner's full tenancy list, relocated here from the Dashboard (Home
 * tab) — the Dashboard now shows a summary; this is the drill-down list.
 * Owns its own fetch directly (rather than a thin query+title wrapper)
 * because the status filter needs to cross-reference tenancies against the
 * current month's rent periods.
 */
export function RentListScreen({ navigation, uid }: Props) {
  const theme = useTheme();
  const ownerId = useMemo(() => asUserId(uid), [uid]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const { data: tenancies, loading, error, fromCache } = useCollection(useMemo(() => tenanciesByOwner(ownerId), [ownerId]));
  const { data: periods } = useCollection(useMemo(() => rentPeriodsByOwner(ownerId), [ownerId]));
  const { data: payments } = useCollection(useMemo(() => rentPaymentsByOwner(ownerId), [ownerId]));

  if (loading && tenancies.length === 0) {
    return <CenteredMessage text="Loading your tenancies…" />;
  }
  if (error) {
    return <CenteredMessage text={`Couldn't load your tenancies: ${error.message}`} />;
  }

  const thisMonthKey = toPeriodKey(todayIST());
  const filtered =
    statusFilter === 'all'
      ? tenancies
      : statusFilter === 'ended'
        ? tenancies.filter(t => t.status === 'ended')
        : tenancies.filter(t => tenancyRentBucket(t.id, thisMonthKey, periods, payments) === statusFilter);

  // Most recent paidOn across all of a tenancy's payments — a plain string
  // max works since CalendarDate ("YYYY-MM-DD") sorts lexicographically.
  // Phrased "Last paid", not bare "Paid", so it reads unambiguously next to
  // a Pending/Partial badge — it's the tenancy's payment history, not a
  // claim about the current month.
  function lastPaidLabel(tenancyId: string): string | undefined {
    let latest: CalendarDate | undefined;
    for (const p of payments) {
      if (p.tenancyId === tenancyId && (!latest || p.paidOn > latest)) latest = p.paidOn;
    }
    return latest ? `Last paid ${formatCalendarDate(latest)}` : undefined;
  }

  const emptyTitle =
    statusFilter === 'all'
      ? 'No tenancies yet'
      : statusFilter === 'ended'
        ? 'No ended tenancies yet'
        : `No ${FILTER_LABEL[statusFilter].toLowerCase()} tenancies this month`;
  const emptyMessage =
    statusFilter === 'all'
      ? 'Tenancies you create will show up here.'
      : statusFilter === 'ended'
        ? "Tenants who've moved out will show up here."
        : 'Try a different filter.';

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.chipScroll, { marginBottom: theme.spacing.md }]}>
        <View style={[styles.chipRow, { gap: theme.spacing.xs }]}>
          {FILTERS.map(f => (
            <Chip key={f} label={FILTER_LABEL[f]} selected={statusFilter === f} onPress={() => setStatusFilter(f)} />
          ))}
        </View>
      </ScrollView>

      <TenancyListView
        tenancies={filtered}
        onSelect={tenancyId => navigation.navigate('Ledger', { tenancyId })}
        emptyTitle={emptyTitle}
        emptyMessage={emptyMessage}
        subtitleExtra={lastPaidLabel}
        statusRow={id => tenancyRentRow(asTenancyId(id), thisMonthKey, periods, payments)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  // flexGrow: 0 is load-bearing — see ExpenseListScreen.tsx's identical
  // chipScroll style for why an unbounded horizontal ScrollView balloons.
  chipScroll: { flexGrow: 0 },
  chipRow: { flexDirection: 'row', alignItems: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});
