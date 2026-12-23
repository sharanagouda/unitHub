import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { asUserId } from '@domain/ids';
import {
  addMonthsToKey,
  firstOfMonth,
  formatCalendarDate,
  periodKeyLabel,
  todayIST,
  toPeriodKey,
  type CalendarDate,
  type PeriodKey,
} from '@domain/dates';
import { formatMoney, sum } from '@domain/money';
import { EXPENSE_CATEGORIES, type ExpenseCategory, type ExpenseDoc } from '@data/schemas/expense';
import { expensesByOwner, repairsByOwner, unitsByOwner } from '@data/refs';
import { RepairsListView } from '@features/repairs/RepairsListView';
import { useSwipeTabs } from '@ui/hooks/useSwipeTabs';
import { unitLabel } from '@ui/unitLabel';
import { useCollection } from '@data/hooks/useCollection';
import type { OwnerExpensesStackParamList } from '@navigation/types';
import { useTheme } from '@ui/ThemeProvider';
import { Badge } from '@ui/components/Badge';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { EmptyState } from '@ui/components/EmptyState';
import { ListRow } from '@ui/components/ListRow';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { QuickActionTile } from '@ui/components/QuickActionTile';
import { Screen } from '@ui/components/Screen';
import { StatCard } from '@ui/components/StatCard';
import { ThemedText } from '@ui/components/ThemedText';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';
import { useT, type StringKey, type Translate } from '@i18n';

type Props = NativeStackScreenProps<OwnerExpensesStackParamList, 'ExpenseList'> & {
  uid: string;
};

type Section = 'expenses' | 'issues';
const SECTIONS: readonly Section[] = ['expenses', 'issues'];
const SECTION_LABEL: Record<Section, StringKey> = { expenses: 'tabs.expenses', issues: 'tabs.issues' };

type RangeFilter = 'month' | 'last3' | 'all';
const RANGE_LABEL: Record<RangeFilter, StringKey> = {
  month: 'common.thisMonth',
  last3: 'common.last3Months',
  all: 'common.allTime',
};
const RANGE_SPENT: Record<RangeFilter, StringKey> = {
  month: 'expenses.spentMonth',
  last3: 'expenses.spentLast3',
  all: 'expenses.spentAll',
};

function inRange(date: CalendarDate, range: RangeFilter, todayKey: PeriodKey): boolean {
  if (range === 'all') return true;
  if (range === 'month') return toPeriodKey(date) === todayKey;
  return date >= firstOfMonth(addMonthsToKey(todayKey, -2));
}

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
 * The owner's own out-of-pocket costs — repairs, utility bills, maintenance.
 * Never tenant-visible (see firestore.rules). Filtering is client-side, same
 * convention OwnerHomeScreen uses to narrow rentPeriodsByOwner down to
 * "this month" — see expensesByOwner's doc comment.
 */
export function ExpenseListScreen({ navigation, uid }: Props) {
  const theme = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const ownerId = useMemo(() => asUserId(uid), [uid]);

  const query = useMemo(() => expensesByOwner(ownerId), [ownerId]);
  const { data: expenses, loading, error, fromCache } = useCollection(query);
  // Issues live here too (Expenses | Issues tabs, swipeable), so fixed ones
  // and what they cost stay findable after they leave Home's open list.
  // No stack header: the tab bar is the top of the screen.
  const { activeTab, switchTab, pagerProps, pagerRef } = useSwipeTabs(SECTIONS, 'expenses');
  const { data: repairs } = useCollection(useMemo(() => repairsByOwner(ownerId), [ownerId]));
  const { data: units } = useCollection(useMemo(() => unitsByOwner(ownerId), [ownerId]));
  const unitName = new Map(units.map(u => [u.id as string, unitLabel(u)]));

  const tabBar = (
    <View
      accessibilityRole="tablist"
      style={[
        styles.tabBar,
        { paddingTop: insets.top, backgroundColor: theme.colors.surface, borderBottomColor: theme.colors.border },
      ]}
    >
      {SECTIONS.map(s => {
        const active = s === activeTab;
        return (
          <Pressable
            key={s}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => switchTab(s)}
            style={[styles.tab, active && { borderBottomColor: theme.colors.primary }]}
          >
            <ThemedText
              variant="subtitle"
              style={{ color: active ? theme.colors.primary : theme.colors.textMuted }}
            >
              {t(SECTION_LABEL[s])}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );

  const issuesPage = (
    <View key="issues" style={styles.page}>
      <Screen>
        <OfflineBanner visible={fromCache} />
        <RepairsListView
          repairs={repairs}
          viewer="owner"
          context={r => unitName.get(r.unitId)}
          onOpen={repairId => navigation.navigate('RepairDetail', { repairId })}
        />
      </Screen>
    </View>
  );

  const expensesPage =
    loading && expenses.length === 0 ? (
      <CenteredMessage text={t('expenses.loading')} />
    ) : error ? (
      <CenteredMessage text={t('expenses.loadError', { error: error.message })} />
    ) : (
      <ExpensesPage expenses={expenses} fromCache={fromCache} onAdd={() => navigation.navigate('AddExpense')} />
    );

  return (
    <View style={[styles.page, { backgroundColor: theme.colors.background }]}>
      {tabBar}
      <PagerView ref={pagerRef} {...pagerProps}>
        <View key="expenses" style={styles.page}>
          {expensesPage}
        </View>
        {issuesPage}
      </PagerView>
    </View>
  );
}

function ExpensesPage({
  expenses,
  fromCache,
  onAdd,
}: {
  expenses: ExpenseDoc[];
  fromCache: boolean;
  onAdd: () => void;
}) {
  const theme = useTheme();
  const t = useT();
  const [category, setCategory] = useState<'all' | ExpenseCategory>('all');
  const [range, setRange] = useState<RangeFilter>('month');
  const todayKey = toPeriodKey(todayIST());

  const filtered = expenses
    .filter(e => (category === 'all' || e.category === category) && inRange(e.date, range, todayKey))
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  // Follows the same filters as the list below it, not hardcoded to "this
  // month" — switching to "All time" (or a category) updates both the
  // list and this total together, so there's always a visible sum for
  // whatever's currently being looked at, including a genuine all-time
  // total.
  const filteredSpent = sum(filtered.map(e => e.amountPaise));

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />

      {/* StatCard uses flex:1, which only resolves against a bounded
          flexDirection:'row' sibling group (see OwnerHomeScreen's 3-card
          row) — standalone in a column it collapses to near-zero height,
          so it's wrapped in a row here even though there's just one. */}
      <View style={[styles.statRow, { marginBottom: theme.spacing.md }]}>
        <StatCard label={t(RANGE_SPENT[range])} value={formatMoney(filteredSpent)} />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.chipScroll, { marginBottom: theme.spacing.sm }]}
      >
        <View style={[styles.chipRow, { gap: theme.spacing.xs }]}>
          <Chip label={t('common.allCategories')} selected={category === 'all'} onPress={() => setCategory('all')} />
          {EXPENSE_CATEGORIES.map(c => (
            <Chip key={c} label={t(`expenseCategory.${c}`)} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </View>
      </ScrollView>

      <View style={[styles.chipRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
        {(['month', 'last3', 'all'] as const).map(r => (
          <Chip key={r} label={t(RANGE_LABEL[r])} selected={range === r} onPress={() => setRange(r)} />
        ))}
      </View>

      <QuickActionTile label={t('expenses.add')} onPress={onAdd} />

      <ThemedText variant="subtitle" style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm }}>
        {t('common.history')}
      </ThemedText>

      {filtered.length === 0 ? (
        <EmptyState title={t('expenses.none')} message={t('expenses.noneHint')} />
      ) : (
        <ScreenScrollView bleedTop={false}>
          {filtered.map(e => {
            const subtitle = splitSubtitle(e, t);
            return (
              <ListRow
                key={e.id}
                title={formatCalendarDate(e.date)}
                {...(subtitle !== undefined ? { subtitle } : {})}
                trailing={
                  <View style={[styles.trailingColumn, { gap: theme.spacing.xs }]}>
                    <ThemedText variant="body">{formatMoney(e.amountPaise)}</ThemedText>
                    <Badge label={t(`expenseCategory.${e.category}`)} tone="neutral" />
                    {e.split ? <Badge label={t('expenses.splitBadge', { n: e.split.shares.length })} tone="credit" /> : null}
                  </View>
                }
              />
            );
          })}
        </ScreenScrollView>
      )}
    </Screen>
  );
}

/** The note, plus for a split bill which month's rent the shares went on:
 *  "Tanker cleaning\nSplit with 6 tenants · added to November 2026 rent". */
function splitSubtitle(e: ExpenseDoc, t: Translate): string | undefined {
  const n = e.split?.shares.length ?? 0;
  const split = e.split
    ? t(n === 1 ? 'expenses.splitOne' : 'expenses.splitMany', { n, month: periodKeyLabel(e.split.monthKey) })
    : undefined;
  return [e.note, split].filter(Boolean).join('\n') || undefined;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  tabBar: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  statRow: { flexDirection: 'row' },
  // flexGrow: 0 is load-bearing: a horizontal ScrollView with no bounded
  // height otherwise stretches to fill the remaining flex space of its
  // column parent, ballooning every chip inside it to that height.
  chipScroll: { flexGrow: 0 },
  chipRow: { flexDirection: 'row', alignItems: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  trailingColumn: { alignItems: 'flex-end' },
});
