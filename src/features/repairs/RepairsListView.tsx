import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatCalendarDate, toCalendarDateIST } from '@domain/dates';
import { formatMoney, sum, type Paise } from '@domain/money';
import type { RepairDoc } from '@data/schemas/repair';
import { useTheme } from '@ui/ThemeProvider';
import { Badge } from '@ui/components/Badge';
import { EmptyState } from '@ui/components/EmptyState';
import { ListRow } from '@ui/components/ListRow';
import { PhotoThumbnail } from '@ui/components/PhotoThumbnail';
import { ScreenFlatList } from '@ui/components/ScreenScrollView';
import { StatCard } from '@ui/components/StatCard';
import { ThemedText } from '@ui/components/ThemedText';
import { ZoomableImageViewer } from '@ui/components/ZoomableImageViewer';
import { useT } from '@i18n';

type StatusTab = 'open' | 'completed';

interface Props {
  repairs: readonly RepairDoc[];
  /** Whose spend the Completed total counts: the owner's costs or the tenant's. */
  viewer: 'owner' | 'tenant';
  onOpen: (repairId: string) => void;
  /** Extra first line per row, e.g. the unit for an owner with several. */
  context?: (r: RepairDoc) => string | undefined;
  /** Shown above the tabs (e.g. "Report an issue"). */
  header?: ReactNode;
}

const day = (t: { toDate: () => Date }) => formatCalendarDate(toCalendarDateIST(t.toDate()));

/** What this viewer paid for a completed repair, if they recorded it. */
export function paidBy(r: RepairDoc, viewer: 'owner' | 'tenant'): Paise | undefined {
  const v = viewer === 'owner' ? r.costPaise : r.tenantCostPaise;
  return v ?? undefined;
}

/**
 * Issues split into Open and Completed, so closed ones stay findable. The
 * Completed tab totals what this viewer paid for repairs — owner and tenant
 * each see their own spend.
 */
export function RepairsListView({ repairs, viewer, onOpen, context, header }: Props) {
  const theme = useTheme();
  const t = useT();
  const [tab, setTab] = useState<StatusTab>('open');
  const [photoRepair, setViewerRepair] = useState<RepairDoc | null>(null);

  const newestFirst = (a: RepairDoc, b: RepairDoc) => b.reportedAt.toDate().getTime() - a.reportedAt.toDate().getTime();
  const open = repairs.filter(r => r.status === 'open').sort(newestFirst);
  const completed = repairs
    .filter(r => r.status === 'completed')
    .sort((a, b) => (b.completedAt?.toDate().getTime() ?? 0) - (a.completedAt?.toDate().getTime() ?? 0));
  const shown = tab === 'open' ? open : completed;
  const spent = sum(completed.map(r => paidBy(r, viewer) ?? (0 as Paise)));

  return (
    <>
      {header}
      <View style={[styles.tabRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
        <TabChip label={t('issues.openCount', { n: open.length })} selected={tab === 'open'} onPress={() => setTab('open')} />
        <TabChip label={t('issues.completedCount', { n: completed.length })} selected={tab === 'completed'} onPress={() => setTab('completed')} />
      </View>

      {tab === 'completed' && completed.length > 0 ? (
        <View style={[styles.statRow, { marginBottom: theme.spacing.md }]}>
          <StatCard label={viewer === 'owner' ? t('issues.ownerSpent') : t('issues.tenantPaid')} value={formatMoney(spent)} />
        </View>
      ) : null}

      {shown.length === 0 ? (
        <EmptyState
          title={tab === 'open' ? t('issues.noneOpen') : t('issues.noneCompleted')}
          message={tab === 'open' ? t('issues.noneOpenHint') : t('issues.noneCompletedHint')}
        />
      ) : (
        <ScreenFlatList
          bleedTop={false}
          data={shown}
          keyExtractor={r => r.id}
          renderItem={({ item: r }) => {
            const paid = paidBy(r, viewer);
            const when =
              r.status === 'completed' && r.completedAt
                ? t('issues.completedOn', { date: day(r.completedAt) })
                : t('issues.reportedOn', { date: day(r.reportedAt) });
            const subtitle = [context?.(r), when].filter(Boolean).join('\n');
            return (
              <ListRow
                title={r.title}
                subtitle={subtitle}
                {...(r.photoUrls[0]
                  ? { leading: <PhotoThumbnail uri={r.photoUrls[0]} onPress={() => setViewerRepair(r)} /> }
                  : {})}
                trailing={
                  <View style={[styles.trailing, { gap: theme.spacing.xs }]}>
                    {paid !== undefined ? <ThemedText variant="body">{formatMoney(paid)}</ThemedText> : null}
                    <Badge
                      label={r.status === 'open' ? t('common.open') : t('common.completed')}
                      tone={r.status === 'open' ? 'warning' : 'success'}
                    />
                  </View>
                }
                onPress={() => onOpen(r.id)}
              />
            );
          }}
        />
      )}

      <ZoomableImageViewer
        uris={photoRepair?.photoUrls ?? []}
        initialIndex={0}
        visible={photoRepair !== null}
        onClose={() => setViewerRepair(null)}
      />
    </>
  );
}

function TabChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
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

const styles = StyleSheet.create({
  tabRow: { flexDirection: 'row' },
  statRow: { flexDirection: 'row' },
  trailing: { alignItems: 'flex-end' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});
