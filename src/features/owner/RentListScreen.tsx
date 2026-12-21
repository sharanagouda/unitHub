import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { asTenancyId, asUserId } from '@domain/ids';
import { formatCalendarDate, periodKeyLabel, todayIST, type CalendarDate } from '@domain/dates';
import { collectingPeriodKey } from '@domain/rent/collection';
import { tenancyRentBucket, tenancyRentRow } from '@domain/rent/status';
import {
  floorsByOwner,
  propertiesByOwner,
  rentPaymentsByOwner,
  rentPeriodsByOwner,
  tenanciesByOwner,
  unitsByOwner,
} from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { useRentCollection } from '@data/hooks/useRentCollection';
import { CenteredMessage } from '@navigation/CenteredMessage';
import type { OwnerRentStackParamList } from '@navigation/types';
import { useTheme } from '@ui/ThemeProvider';
import { unitLabel } from '@ui/unitLabel';
import { Icon } from '@ui/components/Icon';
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
  // Additive only, for locationLabel below — never gates this screen's own
  // loading/error, same reasoning as LedgerScreen's unit/meter/property
  // fetches: a tenancy row is still useful before these resolve, just
  // without its floor/unit line for a moment.
  const { data: units } = useCollection(useMemo(() => unitsByOwner(ownerId), [ownerId]));
  const { data: floors } = useCollection(useMemo(() => floorsByOwner(ownerId), [ownerId]));
  const { data: properties } = useCollection(useMemo(() => propertiesByOwner(ownerId), [ownerId]));
  const rentCollection = useRentCollection(uid);

  if (loading && tenancies.length === 0) {
    return <CenteredMessage text="Loading your tenancies…" />;
  }
  if (error) {
    return <CenteredMessage text={`Couldn't load your tenancies: ${error.message}`} />;
  }

  // The month being collected — last month by default (arrears), see
  // @domain/rent/collection.
  const thisMonthKey = collectingPeriodKey(todayIST(), rentCollection);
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

  // "Shanti Residency · Ground Floor · Unit 12 · 2 BHK" — this list spans
  // every property an owner has (tenanciesByOwner, not scoped to one), so
  // two tenants named the same, or just two different units, would
  // otherwise be indistinguishable rows. The property name only appears
  // once there's more than one — same "only show when ambiguous" rule
  // OwnerHomeScreen's own property chip row already follows.
  function locationLabel(tenancyId: string): string | undefined {
    const tenancy = tenancies.find(t => t.id === tenancyId);
    const unit = tenancy ? units.find(u => u.id === tenancy.unitId) : undefined;
    const floor = unit?.floorId ? floors.find(f => f.id === unit.floorId) : undefined;
    const property = unit ? properties.find(p => p.id === unit.propertyId) : undefined;
    const unitLine = unit ? unitLabel(unit) : undefined;
    const parts = [properties.length > 1 ? property?.name : undefined, floor?.label, unitLine].filter(
      (s): s is string => s !== undefined,
    );
    return parts.length > 0 ? parts.join(' · ') : undefined;
  }

  const emptyTitle =
    statusFilter === 'all'
      ? 'No tenancies yet'
      : statusFilter === 'ended'
        ? 'No ended tenancies yet'
        : `No ${FILTER_LABEL[statusFilter].toLowerCase()} tenancies for ${periodKeyLabel(thisMonthKey)}`;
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

      <View style={[styles.captionRow, { marginBottom: theme.spacing.sm, gap: theme.spacing.sm }]}>
        <ThemedText variant="muted" style={styles.caption}>
          {/* Nothing is being collected without an active tenancy. */}
          {tenancies.some(t => t.status === 'active')
            ? `Collecting ${periodKeyLabel(thisMonthKey)} rent (${rentCollection === 'arrears' ? 'after the month' : 'in advance'})`
            : ''}
        </ThemedText>
        <Pressable
          onPress={() => navigation.navigate('ExportRent')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Download Excel"
          style={({ pressed }) => [styles.downloadLink, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Icon name="download" size={18} color={theme.colors.primary} />
          <ThemedText variant="label" style={{ color: theme.colors.primary, marginLeft: 4 }}>
            Excel
          </ThemedText>
        </Pressable>
      </View>

      <TenancyListView
        tenancies={filtered}
        onSelect={tenancyId => navigation.navigate('Ledger', { tenancyId })}
        emptyTitle={emptyTitle}
        emptyMessage={emptyMessage}
        subtitleExtra={lastPaidLabel}
        locationLabel={locationLabel}
        statusRow={id => tenancyRentRow(asTenancyId(id), thisMonthKey, periods, payments)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  // flexGrow: 0 is load-bearing — see ExpenseListScreen.tsx's identical
  // chipScroll style for why an unbounded horizontal ScrollView balloons.
  chipScroll: { flexGrow: 0 },
  captionRow: { flexDirection: 'row', alignItems: 'center' },
  caption: { flex: 1 },
  downloadLink: { flexDirection: 'row', alignItems: 'center' },
  chipRow: { flexDirection: 'row', alignItems: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});
