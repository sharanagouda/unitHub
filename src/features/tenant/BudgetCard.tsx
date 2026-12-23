import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { updateDoc } from '@react-native-firebase/firestore';
import { budgetFor, spendByMonth, underBudgetStreak, withBudget } from '@domain/budget';
import { periodKeyLabel, type CalendarDate, type PeriodKey } from '@domain/dates';
import { asUserId } from '@domain/ids';
import { formatMoney, paise, rupees, ZERO, type Paise } from '@domain/money';
import { userDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { useTheme } from '@ui/ThemeProvider';
import { Card } from '@ui/components/Card';
import { ProgressBar } from '@ui/components/ProgressBar';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { sanitizeDecimal } from '@ui/sanitizeInput';
import { useT } from '@i18n';

interface Props {
  uid: string;
  expenses: readonly { date: CalendarDate; amountPaise: Paise }[];
  currentKey: PeriodKey;
}

/**
 * The tenant's monthly budget on the Expenses tab: this month's spending
 * against it, what's left, and how many months in a row they stayed within
 * it (@domain/budget). The budget history lives on their own user doc.
 */
export function BudgetCard({ uid, expenses, currentKey }: Props) {
  const theme = useTheme();
  const t = useT();
  const ref = useMemo(() => userDocRef(asUserId(uid)), [uid]);
  const { data: userDoc } = useDoc(ref);
  const revisions = useMemo(() => userDoc?.budgetRevisions ?? [], [userDoc?.budgetRevisions]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  const spent = useMemo(() => spendByMonth(expenses), [expenses]);
  const budget = budgetFor(revisions, currentKey);
  const spentNow = spent.get(currentKey) ?? ZERO;
  const streak = underBudgetStreak(revisions, spent, currentKey);

  function startEditing() {
    setDraft(budget !== undefined ? String(budget / 100) : '');
    setError(null);
    setEditing(true);
  }

  function save(amountPaise: Paise) {
    setEditing(false);
    // Fire-and-forget like the app's other settings writes: Firestore
    // applies it locally at once and syncs when online.
    updateDoc(ref, { budgetRevisions: withBudget(revisions, currentKey, amountPaise) }).catch(() =>
      setError(t('budget.saveError')),
    );
  }

  if (editing) {
    const amount = Number(draft);
    return (
      <Card>
        <TextField
          label={t('budget.monthlyFrom', { month: periodKeyLabel(currentKey) })}
          value={draft}
          onChangeText={text => setDraft(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="15000"
          autoFocus
        />
        <View style={[styles.row, { gap: theme.spacing.sm }]}>
          <View style={styles.flex}>
            <ThemedButton title={t('common.cancel')} onPress={() => setEditing(false)} variant="secondary" />
          </View>
          {budget !== undefined ? (
            <View style={styles.flex}>
              <ThemedButton title={t('common.remove')} onPress={() => save(ZERO)} variant="secondary" />
            </View>
          ) : null}
          <View style={styles.flex}>
            <ThemedButton title={t('common.save')} onPress={() => save(rupees(amount))} disabled={!(amount > 0)} />
          </View>
        </View>
      </Card>
    );
  }

  if (budget === undefined) {
    return (
      <Card>
        <ThemedText variant="body">{t('budget.setTitle')}</ThemedText>
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs, marginBottom: theme.spacing.sm }}>
          {t('budget.setHint')}
        </ThemedText>
        <ThemedButton title={t('budget.set')} onPress={startEditing} variant="secondary" />
        {error ? <ThemedText variant="error">{error}</ThemedText> : null}
      </Card>
    );
  }

  const over = spentNow > budget;
  const fraction = spentNow / budget;
  const barColor = over ? theme.colors.danger : fraction >= 0.8 ? theme.colors.warning : theme.colors.success;
  const left = paise(budget - spentNow);

  return (
    <Card>
      <View style={styles.row}>
        <ThemedText variant="subtitle" style={styles.flex}>
          {t('budget.title', { month: periodKeyLabel(currentKey) })}
        </ThemedText>
        <Pressable onPress={startEditing} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('budget.edit')}>
          <ThemedText variant="label" style={{ color: theme.colors.primary }}>
            {t('common.edit')}
          </ThemedText>
        </Pressable>
      </View>
      <View style={[styles.row, styles.baseline, { marginTop: theme.spacing.xs, marginBottom: theme.spacing.xs }]}>
        <ThemedText variant="body">{formatMoney(spentNow)}</ThemedText>
        <ThemedText variant="muted">{` / ${formatMoney(budget)}`}</ThemedText>
      </View>
      <ProgressBar fraction={fraction} color={barColor} />
      <ThemedText
        variant="body"
        style={{ marginTop: theme.spacing.xs, color: over ? theme.colors.danger : theme.colors.text }}
      >
        {over ? t('budget.over', { amount: formatMoney(paise(-left)) }) : t('budget.left', { amount: formatMoney(left) })}
      </ThemedText>
      {streak > 0 ? (
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
          {`${streak >= 3 ? '🔥 ' : ''}${streak === 1 ? t('budget.streakOne') : t('budget.streakMany', { n: streak })}`}
        </ThemedText>
      ) : null}
      {error ? <ThemedText variant="error">{error}</ThemedText> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  baseline: { alignItems: 'baseline' },
  flex: { flex: 1 },
});
