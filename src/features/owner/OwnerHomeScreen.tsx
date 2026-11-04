import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { updateDoc } from '@react-native-firebase/firestore';
import { asUserId, type FloorId } from '@domain/ids';
import { todayIST, toPeriodKey, periodKeyLabel } from '@domain/dates';
import { formatINR, sub, sum, floorZero, ZERO, type Paise } from '@domain/money';
import { activeTenancyForUnit } from '@domain/occupancy';
import type { PropertyDoc } from '@data/schemas/property';
import type { RepairDoc } from '@data/schemas/repair';
import { propertiesByOwner, propertyDocRef, rentPeriodsByOwner, repairsByOwner, tenanciesByOwner, unitsByOwner } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { greeting } from '@ui/greeting';
import { useTheme } from '@ui/ThemeProvider';
import { Badge } from '@ui/components/Badge';
import { EmptyState } from '@ui/components/EmptyState';
import { ListRow } from '@ui/components/ListRow';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { PhotoThumbnail } from '@ui/components/PhotoThumbnail';
import { QuickActionTile } from '@ui/components/QuickActionTile';
import { Screen } from '@ui/components/Screen';
import { StatCard } from '@ui/components/StatCard';
import { ThemedText } from '@ui/components/ThemedText';
import { ZoomableImageViewer } from '@ui/components/ZoomableImageViewer';
import { FloorsAccordion } from '@features/units/FloorListScreen';

// Loose on purpose, same precedent as FloorListScreen.tsx's UnitsNav: this
// screen crosses into two sibling tabs ("Add Rent" → the Rent tab,
// "Add Repair" → the Expenses tab's AddExpense) in addition to its own
// stack's routes. React Navigation resolves a route name it can't find in
// the current navigator by asking the parent automatically, so a plain
// `navigate('Rent')` from here works with no extra wiring — the type just
// needs to say so explicitly.
type DashboardNav = {
  navigate: {
    (screen: 'AddProperty'): void;
    (screen: 'AddUnit', params: { propertyId: string; floorId: string }): void;
    (screen: 'AddFloor', params: { propertyId: string }): void;
    (screen: 'AddTenant', params: { unitId: string; forceEnded?: boolean }): void;
    (screen: 'Ledger', params: { tenancyId: string }): void;
    (screen: 'RepairDetail', params: { repairId: string }): void;
    (screen: 'AddExpense'): void;
    (screen: 'Rent'): void;
    (screen: 'Expenses', params: { screen: 'AddExpense' }): void;
  };
};

interface Props {
  navigation: DashboardNav;
  uid: string;
}

/** A plain track + fill bar — this phase's only caller, so not promoted to
 *  a shared `ui/components` primitive yet. */
function ProgressBar({ fraction }: { fraction: number }) {
  const theme = useTheme();
  const clamped = Math.max(0, Math.min(1, fraction));
  return (
    <View style={[styles.track, { backgroundColor: theme.colors.border }]}>
      <View style={[styles.fill, { backgroundColor: theme.colors.primary, width: `${clamped * 100}%` }]} />
    </View>
  );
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
  const ownerId = useMemo(() => asUserId(uid), [uid]);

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
  const { data: repairs } = useCollection(useMemo(() => repairsByOwner(ownerId), [ownerId]));
  const { data: units } = useCollection(useMemo(() => unitsByOwner(ownerId), [ownerId]));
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
    return <CenteredMessage text="Loading your dashboard…" />;
  }
  if (error) {
    return <CenteredMessage text={`Couldn't load your dashboard: ${error.message}`} />;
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
      <Screen>
        <OfflineBanner visible={fromCache} />
        <EmptyState title="No properties yet" message="Add your first property to start organizing floors and units." />
        <QuickActionTile label="+ Add property" onPress={() => navigation.navigate('AddProperty')} />
      </Screen>
    );
  }

  // Defaults to the first (oldest) property until the owner taps another chip.
  const selectedProperty = activeProperties.find(p => p.id === selectedPropertyId) ?? activeProperties[0];
  if (!selectedProperty) {
    return <CenteredMessage text="Couldn't load your property." />;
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
      'Remove this property?',
      `"${property.name}" will be hidden from your dashboard. Its floors, units and tenancy history are kept, not deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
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
  const firstVacantUnit = activeUnits.find(u => activeTenancyForUnit(u.id, tenancies) === undefined);

  // This month's rent, scoped to this property: RentPeriodDoc only carries
  // tenancyId, not propertyId/unitId, so the link is tenancy → unit →
  // propertyId via the owner-wide `units`/`tenancies` already fetched above.
  const propertyTenancyIds = new Set(
    tenancies.filter(t => units.find(u => u.id === t.unitId)?.propertyId === selectedProperty.id).map(t => t.id),
  );
  const thisMonthKey = toPeriodKey(todayIST());
  const thisMonthPeriods = periods.filter(p => p.key === thisMonthKey && propertyTenancyIds.has(p.tenancyId));
  const expectedPaise = sum(thisMonthPeriods.map(p => p.expectedPaise));
  const paidPaise = sum(thisMonthPeriods.map(p => p.paidPaise));
  const pendingPaise = floorZero(sub(expectedPaise, paidPaise));
  const statValue = (amount: Paise) => (periodsLoading ? '—' : formatINR(amount));

  const openRepairs = repairs.filter(
    r => r.status === 'open' && units.find(u => u.id === r.unitId)?.propertyId === selectedProperty.id,
  );
  const unitLabel = (unitId: string) => units.find(u => u.id === unitId)?.label;

  const hour = new Date().getHours();

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />

      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false}>
        <ThemedText variant="subtitle">{`${greeting(hour)} 👋`}</ThemedText>

        <View style={styles.propertyHeaderRow}>
          <View style={{ flex: 1 }}>
            <ThemedText variant="title" style={{ marginTop: theme.spacing.xs }}>
              {selectedProperty.name}
            </ThemedText>
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {`${activeUnits.length} Unit${activeUnits.length === 1 ? '' : 's'}`}
            </ThemedText>
          </View>
          {activeProperties.length === 1 ? (
            <Pressable onPress={() => navigation.navigate('AddProperty')} hitSlop={8}>
              <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                + Add property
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
          <StatCard label="Occupied" value={String(occupiedCount)} tone="success" />
          <StatCard label="Vacant" value={String(vacantCount)} tone={vacantCount > 0 ? 'warning' : 'default'} />
          <StatCard label="Rent pending" value={statValue(pendingPaise)} tone={pendingPaise > ZERO ? 'danger' : 'default'} />
        </View>

        <ThemedText variant="subtitle">{periodKeyLabel(thisMonthKey)} Rent</ThemedText>
        <View style={[styles.monthRow, { marginTop: theme.spacing.xs, marginBottom: theme.spacing.xs }]}>
          <ThemedText variant="body">{statValue(paidPaise)}</ThemedText>
          <ThemedText variant="muted">{` / ${statValue(expectedPaise)}`}</ThemedText>
        </View>
        <ProgressBar fraction={expectedPaise > ZERO ? paidPaise / expectedPaise : 0} />

        <ThemedText variant="subtitle" style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm }}>
          Quick actions
        </ThemedText>
        <View style={{ gap: theme.spacing.sm, marginBottom: theme.spacing.lg }}>
          <View style={[styles.quickRow, { gap: theme.spacing.sm }]}>
            <View style={styles.quickCol}>
              <QuickActionTile label="+ Add Rent" onPress={() => navigation.navigate('Rent')} />
            </View>
            <View style={styles.quickCol}>
              <QuickActionTile label="+ Add Repair" onPress={() => navigation.navigate('AddExpense')} />
            </View>
          </View>
          <View style={[styles.quickRow, { gap: theme.spacing.sm }]}>
            <View style={styles.quickCol}>
              {firstVacantUnit ? (
                <QuickActionTile
                  label="+ Add Tenant"
                  onPress={() => navigation.navigate('AddTenant', { unitId: firstVacantUnit.id })}
                />
              ) : null}
            </View>
            <View style={styles.quickCol}>
              <QuickActionTile
                label="List Vacancy"
                onPress={() => {
                  // Expand every floor that has at least one vacant unit —
                  // "which floor, which house is vacant" at a glance,
                  // instead of a plain scroll that still leaves every floor
                  // collapsed.
                  const vacantFloorIds = new Set(
                    activeUnits.filter(u => u.floorId && activeTenancyForUnit(u.id, tenancies) === undefined).map(u => u.floorId as FloorId),
                  );
                  setExpandedFloorIds(vacantFloorIds);
                  scrollRef.current?.scrollTo({ y: unitsSectionY, animated: true });
                }}
              />
            </View>
          </View>
        </View>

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
                <PropertyChip label="+ Add new property" selected={false} onPress={() => navigation.navigate('AddProperty')} />
              </View>
            </ScrollView>
          ) : null}

          <ThemedText variant="subtitle" style={{ marginBottom: theme.spacing.sm }}>
            Units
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
              Open issues
            </ThemedText>
            {openRepairs.map(r => {
              const label = unitLabel(r.unitId);
              return (
                <ListRow
                  key={r.id}
                  title={r.title}
                  {...(label ? { subtitle: `Unit ${label}` } : {})}
                  {...(r.photoUrls[0]
                    ? { leading: <PhotoThumbnail uri={r.photoUrls[0]} onPress={() => setViewerRepair(r)} /> }
                    : {})}
                  trailing={<Badge label="Open" tone="warning" />}
                  onPress={() => navigation.navigate('RepairDetail', { repairId: r.id })}
                />
              );
            })}
          </>
        ) : null}

        <ZoomableImageViewer
          uris={viewerRepair?.photoUrls ?? []}
          initialIndex={0}
          visible={viewerRepair !== null}
          onClose={() => setViewerRepair(null)}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  propertyHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  statRow: { flexDirection: 'row' },
  monthRow: { flexDirection: 'row', alignItems: 'baseline' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  quickRow: { flexDirection: 'row' },
  quickCol: { flex: 1 },
  chipScroll: { flexGrow: 0 },
  chipRow: { flexDirection: 'row', alignItems: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});
