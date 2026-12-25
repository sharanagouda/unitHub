import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { updateDoc } from '@react-native-firebase/firestore';
import { asUserId, type FloorId } from '@domain/ids';
import { todayIST, periodKeyLabel } from '@domain/dates';
import { collectingPeriodKey } from '@domain/rent/collection';
import { formatMoney, sub, sum, floorZero, ZERO, type Paise } from '@domain/money';
import { activeTenancyForUnit } from '@domain/occupancy';
import { computeLedger } from '@domain/rent/ledger';
import { rentDueSoon } from '@domain/rent/reminders';
import type { PropertyDoc } from '@data/schemas/property';
import type { RepairDoc } from '@data/schemas/repair';
import {
  propertiesByOwner,
  propertyDocRef,
  rentPaymentsByOwner,
  rentPeriodsByOwner,
  repairsByOwner,
  tenanciesByOwner,
  unitsByOwner,
  userDocRef,
} from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { useOwnerProfileSync } from '@data/ownerProfile';
import { ownerMonthSummary } from '@domain/rent/monthSummary';
import { useRentWidget } from '@lib/rentWidget';
import { useRentCollection } from '@data/hooks/useRentCollection';
import { useRemindersEnabled } from '@lib/reminders';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { Badge } from '@ui/components/Badge';
import { EmptyState } from '@ui/components/EmptyState';
import { ListRow } from '@ui/components/ListRow';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { PhotoThumbnail } from '@ui/components/PhotoThumbnail';
import { ProgressBar } from '@ui/components/ProgressBar';
import { QuickActionTile } from '@ui/components/QuickActionTile';
import { Screen } from '@ui/components/Screen';
import { StatCard } from '@ui/components/StatCard';
import { ThemedText } from '@ui/components/ThemedText';
import { ZoomableImageViewer } from '@ui/components/ZoomableImageViewer';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';
import { FloorsAccordion } from '@features/units/FloorListScreen';
import { AgreementsCard } from './AgreementsCard';
import { RentReviewCard } from './RentReviewCard';
import { RentDueCard } from './RentDueCard';
import { useT, greetingKey } from '@i18n';

// Loose on purpose, same precedent as FloorListScreen.tsx's UnitsNav: this
// screen crosses into two sibling tabs ("Add Rent" → the Rent tab,
// "Add Repair" → the Expenses tab's AddExpense) in addition to its own
// stack's routes. React Navigation resolves a route name it can't find in
// the current navigator by asking the parent automatically, so a plain
// `navigate('Rent')` from here works with no extra wiring — the type just
// needs to say so explicitly. The Rent tab keeps its own stack, so a plain
// `navigate('Rent')` would reopen whatever ledger was left open there;
// `{ screen: 'RentList', pop: true }` goes back to the list instead.
type DashboardNav = {
  navigate: {
    (screen: 'AddProperty'): void;
    (screen: 'AddUnit', params: { propertyId: string; floorId: string }): void;
    (screen: 'AddFloor', params: { propertyId: string }): void;
    (screen: 'AddTenant', params: { unitId: string; forceEnded?: boolean }): void;
    (screen: 'ShareVacancy', params: { unitId: string }): void;
    (screen: 'Ledger', params: { tenancyId: string }): void;
    (screen: 'EditTenant', params: { tenancyId: string }): void;
    (screen: 'AddRentChange', params: { tenancyId: string }): void;
    (screen: 'RepairDetail', params: { repairId: string }): void;
    (screen: 'AddExpense'): void;
    (screen: 'Rent', params: { screen: 'RentList'; pop: true }): void;
    (screen: 'Expenses', params: { screen: 'AddExpense' }): void;
    (screen: 'Expenses', params: { screen: 'ExpenseList'; params: { section: 'issues' }; pop: true }): void;
    (screen: 'Notices', params: { propertyId: string }): void;
  };
};

/** Home lists this many open issues; the rest are a "See all" away in Expenses → Issues. */
export const HOME_ISSUES_MAX = 3;

interface Props {
  navigation: DashboardNav;
  uid: string;
}

function PropertyChip({
  label,
  selected,
  onPress,
  onLongPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      {...(onLongPress ? { onLongPress } : {})}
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
 * The owner's Home tab root — Home and Units merged into one screen. Every
 * property gets the full dashboard: a greeting, the property name and unit
 * count, Occupied/Vacant/Rent-pending stat cards (scoped to that one
 * property), this month's rent progress, a Quick Actions grid, and the
 * floor-grouped unit list (FloorsAccordion) inline below, all in one
 * scroll. With more than one property, a horizontal chip row switches
 * between them — the first one is selected by default, and every stat/
 * action/list below reflects whichever is currently selected.
 */
export function OwnerHomeScreen({ navigation, uid }: Props) {
  const theme = useTheme();
  const t = useT();
  const ownerId = useMemo(() => asUserId(uid), [uid]);
  const openRentList = () => navigation.navigate('Rent', { screen: 'RentList', pop: true });
  const openIssuesList = () =>
    navigation.navigate('Expenses', { screen: 'ExpenseList', params: { section: 'issues' }, pop: true });

  const {
    data: properties,
    loading: propertiesLoading,
    error: propertiesError,
    fromCache: propertiesCached,
  } = useCollection(useMemo(() => propertiesByOwner(ownerId), [ownerId]));
  const {
    data: tenancies,
    loading: tenanciesLoading,
    error: tenanciesError,
    fromCache: tenanciesCached,
  } = useCollection(useMemo(() => tenanciesByOwner(ownerId), [ownerId]));
  const { data: periods, loading: periodsLoading } = useCollection(useMemo(() => rentPeriodsByOwner(ownerId), [ownerId]));
  const rentCollection = useRentCollection(uid);
  // Additive to the "this month" stat below, not its own loading gate —
  // same reasoning as units/repairs. Needed because RentPeriodDoc.paidPaise
  // is a write-once-at-creation cache, never updated when a payment is
  // recorded or voided (see computeLedger's own doc comment) — reading it
  // directly here previously meant the dashboard's Rent pending/progress
  // bar never reflected a payment just recorded, even though the Ledger
  // and Rent-tab screens (which already compute live) did.
  const { data: payments, loading: paymentsLoading } = useCollection(
    useMemo(() => rentPaymentsByOwner(ownerId), [ownerId]),
  );
  const { data: ownerUser } = useDoc(useMemo(() => userDocRef(ownerId), [ownerId]));
  useOwnerProfileSync(ownerId, ownerUser, tenancies);
  const [remindersOn] = useRemindersEnabled();
  // The home-screen widget: this month across every property (DECISIONS #30).
  const summary =
    tenanciesLoading || periodsLoading || paymentsLoading
      ? null
      : ownerMonthSummary(tenancies, periods, payments, todayIST(), rentCollection);
  useRentWidget(
    summary && tenancies.some(tn => tn.status === 'active')
      ? {
          title: t('widget.ownerTitle', { month: periodKeyLabel(summary.monthKey) }),
          line1: t('widget.collected', { paid: formatMoney(summary.paidPaise), expected: formatMoney(summary.expectedPaise) }),
          line2: summary.pendingTenants > 0 ? t('widget.pendingTenants', { n: summary.pendingTenants }) : t('widget.allPaid'),
        }
      : null,
  );
  const { data: repairs } = useCollection(useMemo(() => repairsByOwner(ownerId), [ownerId]));
  const { data: units, loading: unitsLoading } = useCollection(useMemo(() => unitsByOwner(ownerId), [ownerId]));
  const [viewerRepair, setViewerRepair] = useState<RepairDoc | null>(null);

  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);

  // Which floors are expanded in the unit list below — lifted up from
  // FloorsAccordion (rather than its own local state) so "List Vacancy"
  // can force-expand every floor that actually has a vacant unit.
  const [expandedFloorIds, setExpandedFloorIds] = useState<ReadonlySet<FloorId>>(new Set());
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [unitsSectionY, setUnitsSectionY] = useState(0);

  const loading = propertiesLoading || tenanciesLoading;
  const error = propertiesError ?? tenanciesError;
  const fromCache = propertiesCached || tenanciesCached;

  if (loading && properties.length === 0 && tenancies.length === 0) {
    return <CenteredMessage text={t('ownerHome.loading')} />;
  }
  if (error) {
    return <CenteredMessage text={t('ownerHome.loadError', { error: error.message })} />;
  }

  // Active only (archived ones are hidden, never deleted — see
  // confirmRemoveProperty). Sorted oldest-created first, so a newly added
  // property always appends to the end of the chip row instead of landing
  // wherever Firestore's own unordered query happens to place it.
  const activeProperties = [...properties]
    .filter(p => p.status === 'active')
    .sort((a, b) => (a.createdAt?.toDate().getTime() ?? 0) - (b.createdAt?.toDate().getTime() ?? 0));

  if (activeProperties.length === 0) {
    return (
      <Screen topInset>
        <OfflineBanner visible={fromCache} />
        <EmptyState title={t('ownerHome.noProperties')} message={t('ownerHome.noPropertiesHint')} />
        <QuickActionTile label={t('ownerHome.addProperty')} onPress={() => navigation.navigate('AddProperty')} />
      </Screen>
    );
  }

  // Defaults to the first (oldest) property until the owner taps another chip.
  const selectedProperty = activeProperties.find(p => p.id === selectedPropertyId) ?? activeProperties[0];
  if (!selectedProperty) {
    return <CenteredMessage text={t('ownerHome.propertyError')} />;
  }

  function selectProperty(propertyId: string) {
    setSelectedPropertyId(propertyId);
    // A floor id from the previous property would never match here anyway,
    // but clearing explicitly keeps switching predictable rather than
    // relying on that coincidence.
    setExpandedFloorIds(new Set());
  }

  function confirmRemoveProperty(property: PropertyDoc) {
    Alert.alert(
      t('ownerHome.removeTitle'),
      t('ownerHome.removeBody', { name: property.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.remove'),
          style: 'destructive',
          onPress: () => {
            updateDoc(propertyDocRef(property.id), { status: 'archived' }).catch(() => {});
            if (selectedPropertyId === property.id) setSelectedPropertyId(null);
          },
        },
      ],
    );
  }

  function toggleFloor(floorId: FloorId) {
    setExpandedFloorIds(prev => {
      const next = new Set(prev);
      if (next.has(floorId)) next.delete(floorId);
      else next.add(floorId);
      return next;
    });
  }

  const propertyUnits = units.filter(u => u.propertyId === selectedProperty.id);
  const activeUnits = propertyUnits.filter(u => u.status === 'active');
  const occupiedCount = activeUnits.filter(u => activeTenancyForUnit(u.id, tenancies) !== undefined).length;
  const vacantCount = activeUnits.length - occupiedCount;
  const vacantUnits = activeUnits.filter(u => activeTenancyForUnit(u.id, tenancies) === undefined);

  // Expand every floor that has at least one vacant unit and scroll to it —
  // "which floor, which house is vacant" at a glance, instead of a plain
  // scroll that still leaves every floor collapsed. Shared by "List
  // Vacancy" and "+ Add Tenant" (once there's more than one vacant unit to
  // choose from — see that tile's own onPress below).
  function revealVacantUnits() {
    const vacantFloorIds = new Set(vacantUnits.filter(u => u.floorId).map(u => u.floorId as FloorId));
    setExpandedFloorIds(vacantFloorIds);
    scrollRef.current?.scrollTo({ y: unitsSectionY, animated: true });
  }

  // This month's rent, scoped to this property: RentPeriodDoc only carries
  // tenancyId, not propertyId/unitId, so the link is tenancy → unit →
  // propertyId via the owner-wide `units`/`tenancies` already fetched above.
  const propertyTenancyIds = new Set(
    tenancies.filter(tn => units.find(u => u.id === tn.unitId)?.propertyId === selectedProperty.id).map(tn => tn.id),
  );
  const thisMonthKey = collectingPeriodKey(todayIST(), rentCollection);
  const thisMonthPeriods = periods.filter(p => p.key === thisMonthKey && propertyTenancyIds.has(p.tenancyId));
  // computeLedger, not thisMonthPeriods' own paidPaise field directly — see
  // the `payments` fetch above's own comment.
  const thisMonthRows = computeLedger(thisMonthPeriods, payments).rows;
  const expectedPaise = sum(thisMonthRows.map(r => r.period.expectedPaise));
  const paidPaise = sum(thisMonthRows.map(r => r.paidPaise));
  const pendingPaise = floorZero(sub(expectedPaise, paidPaise));
  const statValue = (amount: Paise) => (periodsLoading ? '—' : formatMoney(amount));
  // Same "show a placeholder, not a confident zero" treatment as
  // statValue above — units' own listener can still be resolving its
  // first snapshot even after properties/tenancies (the screen's actual
  // loading gate) have already landed, which previously showed "0 Units"
  // and Occupied/Vacant: 0 for a moment on a property that already has
  // units, right after adding the first one.
  const unitStatValue = (n: number) => (unitsLoading ? '—' : String(n));

  const openRepairs = repairs.filter(
    r => r.status === 'open' && units.find(u => u.id === r.unitId)?.propertyId === selectedProperty.id,
  );
  const unitLabel = (unitId: string) => units.find(u => u.id === unitId)?.label;

  // Rent overdue or due within a week, for this property's tenancies. Waits
  // for periods and payments, so a half-loaded state never shows a paid
  // tenant as due.
  const rentDues =
    remindersOn && !periodsLoading && !paymentsLoading
      ? rentDueSoon(
          tenancies.filter(tn => propertyTenancyIds.has(tn.id)),
          periods,
          payments,
          todayIST(),
          rentCollection,
        )
      : [];

  const hour = new Date().getHours();

  // Quick actions, dealt alternately into two rows (see the ScrollView below).
  const quickActions: { key: string; label: string; onPress: () => void }[] = [
    // The Rent tab only exists once there's a tenancy (OwnerTabs).
    ...(tenancies.length > 0 ? [{ key: 'rent', label: t('ownerHome.addRent'), onPress: openRentList }] : []),
    { key: 'repair', label: t('ownerHome.addRepair'), onPress: () => navigation.navigate('AddExpense') },
    // Only with someone to send to: a tenancy in this property.
    ...(propertyTenancyIds.size > 0
      ? [
          {
            key: 'notice',
            label: t('ownerHome.postNotice'),
            onPress: () => navigation.navigate('Notices', { propertyId: selectedProperty.id }),
          },
        ]
      : []),
    // Both reveal the vacant units rather than guessing which one: picking
    // automatically read as "it just took me somewhere". They stay separate
    // since they read differently (adding a tenant vs. seeing what's vacant).
    ...(vacantUnits[0] ? [{ key: 'tenant', label: t('ownerHome.addTenant'), onPress: revealVacantUnits }] : []),
    { key: 'vacancy', label: t('ownerHome.listVacancy'), onPress: revealVacantUnits },
  ];
  const quickActionRows = [quickActions.filter((_, i) => i % 2 === 0), quickActions.filter((_, i) => i % 2 === 1)];

  return (
    <Screen topInset>
      <OfflineBanner visible={fromCache} />

      <ScreenScrollView ref={scrollRef} bleedTop={false} showsVerticalScrollIndicator={false}>
        <ThemedText variant="subtitle">{`${t(greetingKey(hour))} 👋`}</ThemedText>

        <View style={styles.propertyHeaderRow}>
          <View style={styles.propertyHeaderText}>
            <ThemedText variant="title" style={{ marginTop: theme.spacing.xs }}>
              {selectedProperty.name}
            </ThemedText>
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {unitsLoading
                ? t('ownerHome.loadingUnits')
                : activeUnits.length === 1
                  ? t('ownerHome.unitsOne')
                  : t('ownerHome.unitsMany', { n: activeUnits.length })}
            </ThemedText>
          </View>
          {activeProperties.length === 1 ? (
            <Pressable onPress={() => navigation.navigate('AddProperty')} hitSlop={8}>
              <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                {t('ownerHome.addProperty')}
              </ThemedText>
            </Pressable>
          ) : null}
        </View>

        <View
          style={[
            styles.statRow,
            { gap: theme.spacing.sm, marginTop: theme.spacing.md, marginBottom: theme.spacing.md },
          ]}
        >
          <StatCard label={t('ownerHome.occupied')} value={unitStatValue(occupiedCount)} tone="success" />
          <StatCard
            label={t('ownerHome.vacant')}
            value={unitStatValue(vacantCount)}
            tone={!unitsLoading && vacantCount > 0 ? 'warning' : 'default'}
          />
          <StatCard label={t('ownerHome.rentPending')} value={statValue(pendingPaise)} tone={pendingPaise > ZERO ? 'danger' : 'default'} />
        </View>

        <ThemedText variant="subtitle">{t('ownerHome.monthRent', { month: periodKeyLabel(thisMonthKey) })}</ThemedText>
        <View style={[styles.monthRow, { marginTop: theme.spacing.xs, marginBottom: theme.spacing.xs }]}>
          <ThemedText variant="body">{statValue(paidPaise)}</ThemedText>
          <ThemedText variant="muted">{` / ${statValue(expectedPaise)}`}</ThemedText>
        </View>
        <ProgressBar fraction={expectedPaise > ZERO ? paidPaise / expectedPaise : 0} />

        <RentDueCard
          dues={rentDues}
          tenancies={tenancies}
          unitLabel={unitLabel}
          {...(ownerUser?.name ? { ownerName: ownerUser.name } : {})}
          onOpenLedger={tenancyId => navigation.navigate('Ledger', { tenancyId })}
          onSeeAll={openRentList}
        />

        <AgreementsCard tenancies={tenancies} onOpen={tenancyId => navigation.navigate('EditTenant', { tenancyId })} />
        <RentReviewCard tenancies={tenancies} onOpen={tenancyId => navigation.navigate('AddRentChange', { tenancyId })} />

        <ThemedText variant="subtitle" style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm }}>
          {t('ownerHome.quickActions')}
        </ThemedText>
        {/* Two rows of one-line pills that scroll sideways together, so a
            longer label (or language) never wraps and more fit later. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.chipScroll, { marginBottom: theme.spacing.lg }]}
        >
          <View style={{ gap: theme.spacing.sm }}>
            {quickActionRows.map((row, i) => (
              <View key={i} style={[styles.quickRow, { gap: theme.spacing.sm }]}>
                {row.map(a => (
                  <QuickActionTile key={a.key} label={a.label} onPress={a.onPress} pill />
                ))}
              </View>
            ))}
          </View>
        </ScrollView>

        <View onLayout={e => setUnitsSectionY(e.nativeEvent.layout.y)}>
          {activeProperties.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={[styles.chipScroll, { marginBottom: theme.spacing.sm }]}
            >
              <View style={[styles.chipRow, { gap: theme.spacing.xs }]}>
                {activeProperties.map(p => (
                  <PropertyChip
                    key={p.id}
                    label={p.name}
                    selected={p.id === selectedProperty.id}
                    onPress={() => selectProperty(p.id)}
                    onLongPress={() => confirmRemoveProperty(p)}
                  />
                ))}
                <PropertyChip label={t('ownerHome.addNewProperty')} selected={false} onPress={() => navigation.navigate('AddProperty')} />
              </View>
            </ScrollView>
          ) : null}

          <ThemedText variant="subtitle" style={{ marginBottom: theme.spacing.sm }}>
            {t('ownerHome.units')}
          </ThemedText>

          <FloorsAccordion
            propertyId={selectedProperty.id}
            ownerId={ownerId}
            navigation={navigation}
            expandedFloorIds={expandedFloorIds}
            onToggleFloor={toggleFloor}
          />
        </View>

        {openRepairs.length > 0 ? (
          <>
            <ThemedText variant="subtitle" style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm }}>
              {t('ownerHome.openIssues')}
            </ThemedText>
            {openRepairs.slice(0, HOME_ISSUES_MAX).map(r => {
              const label = unitLabel(r.unitId);
              return (
                <ListRow
                  key={r.id}
                  title={r.title}
                  {...(label ? { subtitle: t('unit.label', { unit: label }) } : {})}
                  {...(r.photoUrls[0]
                    ? { leading: <PhotoThumbnail uri={r.photoUrls[0]} onPress={() => setViewerRepair(r)} /> }
                    : {})}
                  trailing={<Badge label={t('common.open')} tone="warning" />}
                  onPress={() => navigation.navigate('RepairDetail', { repairId: r.id })}
                />
              );
            })}
            {openRepairs.length > HOME_ISSUES_MAX ? (
              <Pressable onPress={openIssuesList} hitSlop={8} style={{ marginTop: theme.spacing.sm }}>
                <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                  {t('ownerHome.seeAllIssues', { n: openRepairs.length })}
                </ThemedText>
              </Pressable>
            ) : null}
          </>
        ) : null}

        <ZoomableImageViewer
          uris={viewerRepair?.photoUrls ?? []}
          initialIndex={0}
          visible={viewerRepair !== null}
          onClose={() => setViewerRepair(null)}
        />
      </ScreenScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  propertyHeaderText: { flex: 1 },
  propertyHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  statRow: { flexDirection: 'row' },
  monthRow: { flexDirection: 'row', alignItems: 'baseline' },
  quickRow: { flexDirection: 'row' },
  chipScroll: { flexGrow: 0 },
  chipRow: { flexDirection: 'row', alignItems: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});
