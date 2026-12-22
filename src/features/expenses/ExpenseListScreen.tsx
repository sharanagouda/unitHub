import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
import { formatINR, sum } from '@domain/money';
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, type ExpenseCategory, type ExpenseDoc } from '@data/schemas/expense';
import { expensesByOwner, repairsByOwner, unitsByOwner } from '@data/refs';
import { RepairsListView } from '@features/repairs/RepairsListView';
import { SegmentedControl } from '@ui/components/SegmentedControl';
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

type Props = NativeStackScreenProps<OwnerExpensesStackParamList, 'ExpenseList'> & {
  uid: string;
};

const SECTION_OPTIONS: ReadonlyArray<{ value: 'expenses' | 'issues'; label: string }> = [
  { value: 'expenses', label: 'Expenses' },
  { value: 'issues', label: 'Issues' },
];

type RangeFilter = 'month' | 'last3' | 'all';
const RANGE_LABEL: Record<RangeFilter, string> = {
  month: 'This month',
  last3: 'Last 3 months',
  all: 'All time',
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
  const ownerId = useMemo(() => asUserId(uid), [uid]);
  const [category, setCategory] = useState<'all' | ExpenseCategory>('all');
  const [range, setRange] = useState<RangeFilter>('month');

  const query = useMemo(() => expensesByOwner(ownerId), [ownerId]);
  const { data: expenses, loading, error, fromCache } = useCollection(query);
  // Issues live here too (Expenses | Issues), so fixed ones and what they
  // cost stay findable after they leave Home's open list.
  const [section, setSection] = useState<'expenses' | 'issues'>('expenses');
  const { data: repairs } = useCollection(useMemo(() => repairsByOwner(ownerId), [ownerId]));
  const { data: units } = useCollection(useMemo(() => unitsByOwner(ownerId), [ownerId]));

  if (loading && expenses.length === 0) {
    return <CenteredMessage text="Loading expenses…" />;
  }
  if (error) {
    return <CenteredMessage text={`Couldn't load expenses: ${error.message}`} />;
  }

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

  const sectionSwitch = (
    <View style={{ marginBottom: theme.spacing.md }}>
      <SegmentedControl options={SECTION_OPTIONS} value={section} onChange={setSection} />
    </View>
  );

  if (section === 'issues') {
    const unitName = new Map(units.map(u => [u.id as string, unitLabel(u)]));
    return (
      <Screen>
        <OfflineBanner visible={fromCache} />
        {sectionSwitch}
        <RepairsListView
          repairs={repairs}
          viewer="owner"
          context={r => unitName.get(r.unitId)}
          onOpen={repairId => navigation.navigate('RepairDetail', { repairId })}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />
      {sectionSwitch}

      {/* StatCard uses flex:1, which only resolves against a bounded
          flexDirection:'row' sibling group (see OwnerHomeScreen's 3-card
          row) — standalone in a column it collapses to near-zero height,
          so it's wrapped in a row here even though there's just one. */}
      <View style={[styles.statRow, { marginBottom: theme.spacing.md }]}>
        <StatCard label={`${RANGE_LABEL[range]} spent`} value={formatINR(filteredSpent)} />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.chipScroll, { marginBottom: theme.spacing.sm }]}
      >
        <View style={[styles.chipRow, { gap: theme.spacing.xs }]}>
          <Chip label="All categories" selected={category === 'all'} onPress={() => setCategory('all')} />
          {EXPENSE_CATEGORIES.map(c => (
            <Chip key={c} label={EXPENSE_CATEGORY_LABEL[c]} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </View>
      </ScrollView>

      <View style={[styles.chipRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
        {(['month', 'last3', 'all'] as const).map(r => (
          <Chip key={r} label={RANGE_LABEL[r]} selected={range === r} onPress={() => setRange(r)} />
        ))}
      </View>

      <QuickActionTile label="Add expense" onPress={() => navigation.navigate('AddExpense')} />

      <ThemedText variant="subtitle" style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm }}>
        History
      </ThemedText>

      {filtered.length === 0 ? (
        <EmptyState title="No expenses" message="Expenses matching these filters will show up here." />
      ) : (
        <ScreenScrollView bleedTop={false}>
          {filtered.map(e => {
            const subtitle = splitSubtitle(e);
            return (
              <ListRow
                key={e.id}
                title={formatCalendarDate(e.date)}
                {...(subtitle !== undefined ? { subtitle } : {})}
                trailing={
                  <View style={[styles.trailingColumn, { gap: theme.spacing.xs }]}>
                    <ThemedText variant="body">{formatINR(e.amountPaise)}</ThemedText>
                    <Badge label={EXPENSE_CATEGORY_LABEL[e.category]} tone="neutral" />
                    {e.split ? <Badge label={`Split · ${e.split.shares.length}`} tone="credit" /> : null}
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
function splitSubtitle(e: ExpenseDoc): string | undefined {
  const n = e.split?.shares.length ?? 0;
  const split = e.split
    ? `Split with ${n} tenant${n === 1 ? '' : 's'} · added to ${periodKeyLabel(e.split.monthKey)} rent`
    : undefined;
  return [e.note, split].filter(Boolean).join('\n') || undefined;
}

const styles = StyleSheet.create({
  statRow: { flexDirection: 'row' },
  // flexGrow: 0 is load-bearing: a horizontal ScrollView with no bounded
  // height otherwise stretches to fill the remaining flex space of its
  // column parent, ballooning every chip inside it to that height.
  chipScroll: { flexGrow: 0 },
  chipRow: { flexDirection: 'row', alignItems: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  trailingColumn: { alignItems: 'flex-end' },
});
