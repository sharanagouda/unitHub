import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { asUserId } from '@domain/ids';
import {
  addMonthsToKey,
  firstOfMonth,
  formatCalendarDate,
  todayIST,
  toPeriodKey,
  type CalendarDate,
  type PeriodKey,
} from '@domain/dates';
import { formatMoney, sum } from '@domain/money';
import {
  PERSONAL_EXPENSE_CATEGORIES,
  type PersonalExpenseCategory,
} from '@data/schemas/personalExpense';
import { personalExpensesByTenant } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import type { TenantExpensesStackParamList } from '@navigation/types';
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
import { BudgetCard } from './BudgetCard';
import { useT, type StringKey } from '@i18n';

type Props = NativeStackScreenProps<TenantExpensesStackParamList, 'ExpenseList'> & {
  uid: string;
};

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
 * The tenant's own personal spending — nothing to do with rent or the
 * property, never owner-visible (see firestore.rules' personalExpenses
 * block). Structurally mirrors the owner's ExpenseListScreen, deliberately
 * — same stat card / category-filter / date-range-filter shape — but reads
 * from the separate `personalExpenses` collection via
 * `personalExpensesByTenant`, not the owner's `expenses`.
 */
export function PersonalExpenseListScreen({ navigation, uid }: Props) {
  const theme = useTheme();
  const t = useT();
  const tenantUserId = useMemo(() => asUserId(uid), [uid]);
  const [category, setCategory] = useState<'all' | PersonalExpenseCategory>('all');
  const [range, setRange] = useState<RangeFilter>('month');

  const query = useMemo(() => personalExpensesByTenant(tenantUserId), [tenantUserId]);
  const { data: expenses, loading, error, fromCache } = useCollection(query);

  if (loading && expenses.length === 0) {
    return <CenteredMessage text={t('expenses.loading')} />;
  }
  if (error) {
    return <CenteredMessage text={t('expenses.loadError', { error: error.message })} />;
  }

  const todayKey = toPeriodKey(todayIST());

  const filtered = expenses
    .filter(e => (category === 'all' || e.category === category) && inRange(e.date, range, todayKey))
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  // Follows the same filters as the list below it — see
  // ExpenseListScreen.tsx's identical comment.
  const filteredSpent = sum(filtered.map(e => e.amountPaise));

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />

      {/* All of this month's spending, whatever the filters below say. */}
      <BudgetCard uid={uid} expenses={expenses} currentKey={todayKey} />

      {/* StatCard uses flex:1 — see ExpenseListScreen.tsx's identical
          comment for why this needs a row wrapper even with one card. */}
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
          {PERSONAL_EXPENSE_CATEGORIES.map(c => (
            <Chip
              key={c}
              label={t(`personalCategory.${c}`)}
              selected={category === c}
              onPress={() => setCategory(c)}
            />
          ))}
        </View>
      </ScrollView>

      <View style={[styles.chipRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
        {(['month', 'last3', 'all'] as const).map(r => (
          <Chip key={r} label={t(RANGE_LABEL[r])} selected={range === r} onPress={() => setRange(r)} />
        ))}
      </View>

      <QuickActionTile label={t('expenses.add')} onPress={() => navigation.navigate('AddExpense')} />

      <ThemedText variant="subtitle" style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm }}>
        {t('common.history')}
      </ThemedText>

      {filtered.length === 0 ? (
        <EmptyState title={t('expenses.none')} message={t('expenses.noneHint')} />
      ) : (
        <ScreenScrollView bleedTop={false}>
          {filtered.map(e => (
            <ListRow
              key={e.id}
              title={formatCalendarDate(e.date)}
              {...(e.note !== undefined ? { subtitle: e.note } : {})}
              trailing={
                <View style={[styles.trailingColumn, { gap: theme.spacing.xs }]}>
                  <ThemedText variant="body">{formatMoney(e.amountPaise)}</ThemedText>
                  <Badge label={t(`personalCategory.${e.category}`)} tone="neutral" />
                </View>
              }
            />
          ))}
        </ScreenScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  statRow: { flexDirection: 'row' },
  chipScroll: { flexGrow: 0 },
  chipRow: { flexDirection: 'row', alignItems: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  trailingColumn: { alignItems: 'flex-end' },
});
