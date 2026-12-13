import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { doc, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import { asExpenseId, asUserId } from '@domain/ids';
import { calendarDate, todayIST } from '@domain/dates';
import { rupees } from '@domain/money';
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, type ExpenseCategory } from '@data/schemas/expense';
import { expensesCol } from '@data/refs';
import { authInstance } from '@lib/auth';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDecimal } from '@ui/sanitizeInput';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { DateField } from '@ui/components/DateField';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';

// Loose on purpose, same precedent as AddTenantScreen: this screen only ever
// calls navigation.goBack(), so it isn't coupled to its stack's full params.
interface Props {
  navigation: { goBack: () => void };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function CategoryChip({ category, selected, onPress }: { category: ExpenseCategory; selected: boolean; onPress: () => void }) {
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
        {EXPENSE_CATEGORY_LABEL[category]}
      </ThemedText>
    </Pressable>
  );
}

/** An owner's own out-of-pocket cost — see expense.ts's doc comment on why
 *  this is a separate collection from RentPeriod.lineItems[]. */
export function AddExpenseScreen({ navigation }: Props) {
  const theme = useTheme();
  const [category, setCategory] = useState<ExpenseCategory>('repairs');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIST() as string);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amountNum = Number(amount);
  const canSubmit = amountNum > 0 && DATE_RE.test(date) && !saving;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const ownerUid = authInstance().currentUser?.uid;
      if (!ownerUid) throw new Error('Not signed in.');

      const ref = doc(expensesCol());
      const trimmedNote = note.trim();
      await setDoc(ref, {
        id: asExpenseId(ref.id),
        ownerId: asUserId(ownerUid),
        category,
        amountPaise: rupees(amountNum),
        date: calendarDate(date),
        ...(trimmedNote ? { note: trimmedNote } : {}),
        createdAt: serverTimestamp(),
      });
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the expense. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="label" style={{ marginBottom: theme.spacing.xs }}>
          Category
        </ThemedText>
        <View style={[styles.chipRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
          {EXPENSE_CATEGORIES.map(c => (
            <CategoryChip key={c} category={c} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </View>

        <TextField
          label="Amount (₹)"
          value={amount}
          onChangeText={text => setAmount(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="500"
        />

        <DateField label="Date" value={date} onChangeText={setDate} />

        <TextField label="Note (optional)" value={note} onChangeText={setNote} placeholder="Bathroom tap leak" />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? 'Saving…' : 'Save expense'} onPress={handleSave} disabled={!canSubmit} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});
