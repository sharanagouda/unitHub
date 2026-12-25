import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { asTenancyId, asUserId } from '@domain/ids';
import { formatCalendarDate, periodKeyLabel, todayIST, type CalendarDate } from '@domain/dates';
import { collectingPeriodKey } from '@domain/rent/collection';
import { rentDueSoon, rentReminderText } from '@domain/rent/reminders';
import { tenancyRentBucket, tenancyRentRow } from '@domain/rent/status';
import {
  floorsByOwner,
  propertiesByOwner,
  rentPaymentsByOwner,
  rentPeriodsByOwner,
  tenanciesByOwner,
  unitsByOwner,
  userDocRef,
} from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { promptSendMessage } from '@lib/phoneActions';
import { useRemindersEnabled } from '@lib/reminders';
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
import { useT, type StringKey } from '@i18n';

type Props = NativeStackScreenProps<OwnerRentStackParamList, 'RentList'> & {
  uid: string;
};

type StatusFilter = 'all' | 'paid' | 'partial' | 'pending' | 'ended';
const FILTERS: readonly StatusFilter[] = ['all', 'paid', 'partial', 'pending', 'ended'];
const FILTER_LABEL: Record<StatusFilter, StringKey> = {
  all: 'status.all',
  paid: 'status.paid',
  partial: 'status.partial',
  pending: 'status.pending',
  ended: 'status.ended',
};
const EMPTY_FOR_MONTH: Record<'paid' | 'partial' | 'pending', StringKey> = {
  paid: 'rentList.noPaid',
  partial: 'rentList.noPartial',
  pending: 'rentList.noPending',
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
  const t = useT();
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
  const { data: ownerUser } = useDoc(useMemo(() => userDocRef(ownerId), [ownerId]));
  const [remindersOn] = useRemindersEnabled();

  if (loading && tenancies.length === 0) {
    return <CenteredMessage text={t('tenantHome.loading')} />;
  }
  if (error) {
    return <CenteredMessage text={t('tenantHome.loadError', { error: error.message })} />;
  }

  // The month being collected — last month by default (arrears), see
  // @domain/rent/collection.
  const thisMonthKey = collectingPeriodKey(todayIST(), rentCollection);
  const filtered =
    statusFilter === 'all'
      ? tenancies
      : statusFilter === 'ended'
        ? tenancies.filter(tn => tn.status === 'ended')
        : tenancies.filter(tn => tenancyRentBucket(tn.id, thisMonthKey, periods, payments) === statusFilter);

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
    return latest ? t('common.lastPaid', { date: formatCalendarDate(latest) }) : undefined;
  }

  // "Shanti Residency · Ground Floor · Unit 12 · 2 BHK" — this list spans
  // every property an owner has (tenanciesByOwner, not scoped to one), so
  // two tenants named the same, or just two different units, would
  // otherwise be indistinguishable rows. The property name only appears
  // once there's more than one — same "only show when ambiguous" rule
  // OwnerHomeScreen's own property chip row already follows.
  function locationLabel(tenancyId: string): string | undefined {
    const tenancy = tenancies.find(tn => tn.id === tenancyId);
    const unit = tenancy ? units.find(u => u.id === tenancy.unitId) : undefined;
    const floor = unit?.floorId ? floors.find(f => f.id === unit.floorId) : undefined;
    const property = unit ? properties.find(p => p.id === unit.propertyId) : undefined;
    const unitLine = unit ? unitLabel(unit) : undefined;
    const parts = [properties.length > 1 ? property?.name : undefined, floor?.label, unitLine].filter(
      (s): s is string => s !== undefined,
    );
    return parts.length > 0 ? parts.join(' · ') : undefined;
  }

  // "Remind" on each tenant whose rent is overdue or due today — the same
  // WhatsApp/SMS message as Home's "Due soon" card. Off with the reminders
  // setting, like that card.
  const dues = new Map(
    (remindersOn ? rentDueSoon(tenancies, periods, payments, todayIST(), rentCollection, 0) : []).map(d => [
      d.tenancyId as string,
      d,
    ]),
  );
  function remindFor(tenancyId: string): (() => void) | undefined {
    const due = dues.get(tenancyId);
    const tenancy = tenancies.find(tn => tn.id === tenancyId);
    if (!due || !tenancy) return undefined;
    const ownerName = ownerUser?.name;
    return () =>
      promptSendMessage(
        tenancy.tenantPhone,
        rentReminderText({ tenantName: tenancy.tenantName, due, ...(ownerName ? { ownerName } : {}) }),
        t('rentDue.remindName', { name: tenancy.tenantName }),
      );
  }

  const emptyTitle =
    statusFilter === 'all'
      ? t('rentList.noTenancies')
      : statusFilter === 'ended'
        ? t('rentList.noEnded')
        : t(EMPTY_FOR_MONTH[statusFilter], { month: periodKeyLabel(thisMonthKey) });
  const emptyMessage =
    statusFilter === 'all'
      ? t('rentList.noTenanciesHint')
      : statusFilter === 'ended'
        ? t('rentList.noEndedHint')
        : t('rentList.tryFilter');

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.chipScroll, { marginBottom: theme.spacing.md }]}>
        <View style={[styles.chipRow, { gap: theme.spacing.xs }]}>
          {FILTERS.map(f => (
            <Chip key={f} label={t(FILTER_LABEL[f])} selected={statusFilter === f} onPress={() => setStatusFilter(f)} />
          ))}
        </View>
      </ScrollView>

      <View style={[styles.captionRow, { marginBottom: theme.spacing.sm, gap: theme.spacing.sm }]}>
        <ThemedText variant="muted" style={styles.caption}>
          {/* Nothing is being collected without an active tenancy. */}
          {tenancies.some(tn => tn.status === 'active')
            ? t(rentCollection === 'arrears' ? 'rentList.collectingArrears' : 'rentList.collectingAdvance', {
                month: periodKeyLabel(thisMonthKey),
              })
            : ''}
        </ThemedText>
        <Pressable
          onPress={() => navigation.navigate('ExportRent')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('rentList.downloadExcel')}
          style={({ pressed }) => [styles.downloadLink, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Icon name="download" size={18} color={theme.colors.primary} />
          <ThemedText variant="label" style={{ ...styles.captionLink, color: theme.colors.primary }}>
            {t('rentList.excel')}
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
        onRemind={remindFor}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  captionLink: { marginLeft: 4 },
  // flexGrow: 0 is load-bearing — see ExpenseListScreen.tsx's identical
  // chipScroll style for why an unbounded horizontal ScrollView balloons.
  chipScroll: { flexGrow: 0 },
  captionRow: { flexDirection: 'row', alignItems: 'center' },
  caption: { flex: 1 },
  downloadLink: { flexDirection: 'row', alignItems: 'center' },
  chipRow: { flexDirection: 'row', alignItems: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});
