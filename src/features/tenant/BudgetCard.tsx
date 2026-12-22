import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { updateDoc } from '@react-native-firebase/firestore';
import { budgetFor, spendByMonth, underBudgetStreak, withBudget } from '@domain/budget';
import { periodKeyLabel, type CalendarDate, type PeriodKey } from '@domain/dates';
import { asUserId } from '@domain/ids';
import { formatINR, paise, rupees, ZERO, type Paise } from '@domain/money';
import { userDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { useTheme } from '@ui/ThemeProvider';
import { Card } from '@ui/components/Card';
import { ProgressBar } from '@ui/components/ProgressBar';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { sanitizeDecimal } from '@ui/sanitizeInput';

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
      setError('Could not save the budget. Try again.'),
    );
  }

  if (editing) {
    const amount = Number(draft);
    return (
      <Card>
        <TextField
          label={`Monthly budget from ${periodKeyLabel(currentKey)} (₹)`}
          value={draft}
          onChangeText={t => setDraft(sanitizeDecimal(t))}
          keyboardType="decimal-pad"
          placeholder="15000"
          autoFocus
        />
        <View style={[styles.row, { gap: theme.spacing.sm }]}>
          <View style={styles.flex}>
            <ThemedButton title="Cancel" onPress={() => setEditing(false)} variant="secondary" />
          </View>
          {budget !== undefined ? (
            <View style={styles.flex}>
              <ThemedButton title="Remove" onPress={() => save(ZERO)} variant="secondary" />
            </View>
          ) : null}
          <View style={styles.flex}>
            <ThemedButton title="Save" onPress={() => save(rupees(amount))} disabled={!(amount > 0)} />
          </View>
        </View>
      </Card>
    );
  }

  if (budget === undefined) {
    return (
      <Card>
        <ThemedText variant="body">Set a monthly budget</ThemedText>
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs, marginBottom: theme.spacing.sm }}>
          See what&apos;s left each month and build a streak of months within budget.
        </ThemedText>
        <ThemedButton title="Set budget" onPress={startEditing} variant="secondary" />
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
          {`${periodKeyLabel(currentKey)} budget`}
        </ThemedText>
        <Pressable onPress={startEditing} hitSlop={8} accessibilityRole="button" accessibilityLabel="Edit budget">
          <ThemedText variant="label" style={{ color: theme.colors.primary }}>
            Edit
          </ThemedText>
        </Pressable>
      </View>
      <View style={[styles.row, styles.baseline, { marginTop: theme.spacing.xs, marginBottom: theme.spacing.xs }]}>
        <ThemedText variant="body">{formatINR(spentNow)}</ThemedText>
        <ThemedText variant="muted">{` / ${formatINR(budget)}`}</ThemedText>
      </View>
      <ProgressBar fraction={fraction} color={barColor} />
      <ThemedText
        variant="body"
        style={{ marginTop: theme.spacing.xs, color: over ? theme.colors.danger : theme.colors.text }}
      >
        {over ? `${formatINR(paise(-left))} over budget` : `${formatINR(left)} left`}
      </ThemedText>
      {streak > 0 ? (
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
          {`${streak >= 3 ? '🔥 ' : ''}${streak} month${streak === 1 ? '' : 's'} in a row within budget`}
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
