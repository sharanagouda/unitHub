import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { FloorId, UserId, PropertyId } from '@domain/ids';
import { activeTenancyForUnit } from '@domain/occupancy';
import { floorsByProperty, tenanciesByOwner, unitsByProperty } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { formatIndianPhone } from '@lib/authErrors';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { unitLabel } from '@ui/unitLabel';
import { Badge } from '@ui/components/Badge';
import { EmptyState } from '@ui/components/EmptyState';
import { Icon } from '@ui/components/Icon';
import { ListRow } from '@ui/components/ListRow';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { QuickActionTile } from '@ui/components/QuickActionTile';
import { useT } from '@i18n';

// Loose on purpose: FloorsAccordion's only caller (OwnerHomeScreen) hands
// it a loose, hand-rolled navigation type of its own — only `navigate`
// with these four specific calls is ever used, so there's no need to
// couple this to that screen's exact navigation prop type (which otherwise
// trips up under exactOptionalPropertyTypes when the two don't
// structurally match).
type UnitsNav = {
  navigate: {
    (screen: 'Ledger', params: { tenancyId: string }): void;
    (screen: 'AddTenant', params: { unitId: string; forceEnded?: boolean }): void;
    (screen: 'ShareVacancy', params: { unitId: string }): void;
    (screen: 'AddUnit', params: { propertyId: string; floorId: string }): void;
    (screen: 'AddFloor', params: { propertyId: string }): void;
  };
};

/**
 * The reusable body — a floor list where tapping a floor expands it inline
 * to show its units, rather than navigating to a separate screen. Embedded
 * directly in OwnerHomeScreen's dashboard for whichever property is
 * currently selected — same "presentational body, no Screen of its own"
 * shape as LedgerView. Brings no ScrollView of its own, so the caller can
 * embed it inside its own single outer ScrollView without nesting two
 * vertical scroll containers.
 *
 * `expandedFloorIds`/`onToggleFloor` are controlled by the caller, not
 * local state — OwnerHomeScreen's "List Vacancy" quick action needs to
 * force-expand every floor that has a vacant unit, which only works if the
 * expand/collapse state lives above this component.
 */
export function FloorsAccordion({
  propertyId,
  ownerId,
  navigation,
  expandedFloorIds,
  onToggleFloor,
}: {
  propertyId: PropertyId;
  ownerId: UserId;
  navigation: UnitsNav;
  expandedFloorIds: ReadonlySet<FloorId>;
  onToggleFloor: (floorId: FloorId) => void;
}) {
  const theme = useTheme();
  const t = useT();

  const { data: floors, loading: floorsLoading, error, fromCache: floorsCached } = useCollection(
    useMemo(() => floorsByProperty(propertyId, ownerId), [propertyId, ownerId]),
  );
  // units/tenancies only feed the *expanded* branch of an already-rendered
  // floor row below — gating the floor list itself behind them too (as a
  // single combined `loading` flag used to) meant one slow listener could
  // leave "Loading floors…" on screen forever even after floors itself had
  // already resolved to an empty list. Each row picks up units/tenancies
  // reactively once they arrive, same as every other listener in this app.
  const { data: units, fromCache: unitsCached } = useCollection(
    useMemo(() => unitsByProperty(propertyId, ownerId), [propertyId, ownerId]),
  );
  const { data: tenancies, fromCache: tenanciesCached } = useCollection(
    useMemo(() => tenanciesByOwner(ownerId), [ownerId]),
  );

  const fromCache = floorsCached || unitsCached || tenanciesCached;

  if (floorsLoading && floors.length === 0) {
    return <CenteredMessage text={t('floors.loading')} />;
  }
  if (error) {
    return <CenteredMessage text={t('floors.loadError', { error: error.message })} />;
  }

  return (
    <>
      <OfflineBanner visible={fromCache} />
      {floors.length === 0 ? (
        <>
          <EmptyState title={t('floors.emptyTitle')} message={t('floors.emptyBody')} />
          <QuickActionTile label={t('floors.addFloor')} onPress={() => navigation.navigate('AddFloor', { propertyId })} />
        </>
      ) : (
        <>
          {floors.map(floor => {
          const expanded = expandedFloorIds.has(floor.id);
          const floorUnits = units.filter(u => u.floorId === floor.id);
          return (
            <View key={floor.id}>
              <ListRow
                title={floor.label}
                trailing={<Icon name={expanded ? 'expandLess' : 'expandMore'} size={22} color={theme.colors.textMuted} />}
                onPress={() => onToggleFloor(floor.id)}
              />
              {expanded ? (
                <View style={{ paddingLeft: theme.spacing.lg }}>
                  {floorUnits.map(u => {
                    const tenancy = activeTenancyForUnit(u.id, tenancies);
                    const occupied = tenancy !== undefined;
                    // Label + type in the title ("G-01 · 1 BHK", or just
                    // "G-01" with no type set) — tenant name and number get
                    // their own subtitle lines instead of being crammed in
                    // alongside, since a name can run long enough to need
                    // the wrap room (ListRow's subtitle allows 2 lines; the
                    // title itself stays single-line so a long name can
                    // never push the unit's own label off-screen).
                    const title = unitLabel(u);
                    const subtitle = occupied ? `${tenancy.tenantName}\n${formatIndianPhone(tenancy.tenantPhone)}` : undefined;
                    return (
                      <ListRow
                        key={u.id}
                        title={title}
                        {...(subtitle ? { subtitle } : {})}
                        trailing={
                          <View style={[styles.unitTrailing, { gap: theme.spacing.sm }]}>
                            <Badge label={occupied ? t('floors.occupied') : t('floors.vacant')} tone={occupied ? 'success' : 'warning'} />
                            {occupied ? (
                              // Backfilling a past tenant on a unit that's
                              // currently occupied by someone else — the
                              // only way to reach AddTenant with
                              // forceEnded:true, since the row's own tap
                              // always goes to the CURRENT tenancy's
                              // Ledger. A nested Pressable's own onPress
                              // fires without bubbling to the row's.
                              <Pressable
                                onPress={() => navigation.navigate('AddTenant', { unitId: u.id, forceEnded: true })}
                                hitSlop={8}
                              >
                                <Icon name="add" size={20} color={theme.colors.textMuted} />
                              </Pressable>
                            ) : (
                              // Vacant: a ready-to-post vacancy message.
                              <Pressable
                                onPress={() => navigation.navigate('ShareVacancy', { unitId: u.id })}
                                hitSlop={8}
                                accessibilityRole="button"
                                accessibilityLabel={t('floors.shareVacancy', { title })}
                              >
                                <Icon name="share" size={20} color={theme.colors.primary} />
                              </Pressable>
                            )}
                          </View>
                        }
                        onPress={() =>
                          occupied
                            ? navigation.navigate('Ledger', { tenancyId: tenancy.id })
                            : navigation.navigate('AddTenant', { unitId: u.id })
                        }
                      />
                    );
                  })}
                  {/* A small gap before the next floor's row. */}
                  <View style={{ marginBottom: theme.spacing.md }}>
                    <QuickActionTile
                      label={t('floors.addUnit')}
                      onPress={() => navigation.navigate('AddUnit', { propertyId, floorId: floor.id })}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          );
          })}
          {/* And after the last tile, so it doesn't sit against the tab bar. */}
          <View style={{ marginTop: theme.spacing.sm, marginBottom: theme.spacing.lg }}>
            <QuickActionTile label={t('floors.addFloor')} onPress={() => navigation.navigate('AddFloor', { propertyId })} />
          </View>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  unitTrailing: { flexDirection: 'row', alignItems: 'center' },
});
