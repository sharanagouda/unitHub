import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { doc, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import { calendarDate, periodKeyLabel, todayIST, type PeriodKey } from '@domain/dates';
import { asUserId } from '@domain/ids';
import { rupees } from '@domain/money';
import { myRentMonths, suggestedPaymentMonth } from '@domain/rent/myRent';
import type { Payment } from '@domain/types';
import { myRentalDocRef, myRentPaymentsByUser, myRentPaymentsCol } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDecimal } from '@ui/sanitizeInput';
import { DateField } from '@ui/components/DateField';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { toMyRental, toMyRentPayment } from './shared';
import { useT } from '@i18n';

interface Props {
  uid: string;
  rentalId: string;
  navigation: { goBack: () => void };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const METHODS: readonly Payment['method'][] = ['upi', 'cash', 'bank', 'other'];

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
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

/** Record rent the owner paid to their own landlord, for one month. */
export function RecordMyRentPaymentScreen({ uid, rentalId, navigation }: Props) {
  const theme = useTheme();
  const t = useT();
  const userId = useMemo(() => asUserId(uid), [uid]);
  const { data: rental, loading } = useDoc(useMemo(() => myRentalDocRef(rentalId), [rentalId]));
  const { data: paymentDocs } = useCollection(useMemo(() => myRentPaymentsByUser(userId), [userId]));

  const [month, setMonth] = useState<PeriodKey | null>(null);
  const [amount, setAmount] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState<string>(todayIST());
  const [method, setMethod] = useState<Payment['method']>('upi');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading && !rental) return <CenteredMessage text={t('common.loading')} />;
  if (!rental) return <CenteredMessage text={t('myRent.gone')} />;

  const payments = paymentDocs.filter(p => p.rentalId === rental.id).map(toMyRentPayment);
  const months = myRentMonths(toMyRental(rental), payments, todayIST());
  if (months.length === 0) return <CenteredMessage text={t('myRent.notStarted')} />;

  const selectedKey = month ?? suggestedPaymentMonth(months) ?? months[0]!.key;
  const selected = months.find(m => m.key === selectedKey) ?? months[0]!;
  // Amount defaults to what's still pending for the chosen month (or a full month's rent).
  const defaultAmount = String((selected.pendingPaise || selected.rentPaise) / 100);
  const amountText = amount ?? defaultAmount;
  const amountNum = Number(amountText);
  const canSave = amountNum > 0 && DATE_RE.test(paidOn) && !saving;

  async function handleSave() {
    if (!canSave || !rental) return;
    setSaving(true);
    setError(null);
    try {
      const ref = doc(myRentPaymentsCol());
      const trimmed = note.trim();
      await setDoc(ref, {
        id: ref.id,
        userId,
        rentalId: rental.id,
        monthKey: selected.key,
        amountPaise: rupees(amountNum),
        paidOn: calendarDate(paidOn),
        method,
        ...(trimmed ? { note: trimmed } : {}),
        createdAt: serverTimestamp(),
      });
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('myRent.paymentError'));
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="label" style={{ marginBottom: theme.spacing.xs }}>
          {t('myRent.forMonth')}
        </ThemedText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
          <View style={[styles.chipRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
            {months.map(m => (
              <Chip
                key={m.key}
                label={`${periodKeyLabel(m.key)}${m.status === 'paid' ? ' ✓' : ''}`}
                selected={m.key === selected.key}
                onPress={() => {
                  setMonth(m.key);
                  setAmount(null);
                }}
              />
            ))}
          </View>
        </ScrollView>

        <TextField
          label={t('myRent.amountPaid')}
          value={amountText}
          onChangeText={text => setAmount(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="7000"
        />
        <DateField label={t('repair.paidOn')} value={paidOn} onChangeText={setPaidOn} />

        <ThemedText variant="label" style={{ marginBottom: theme.spacing.xs }}>
          {t('myRent.method')}
        </ThemedText>
        <View style={[styles.chipRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
          {METHODS.map(m => (
            <Chip key={m} label={t(`method.${m}`)} selected={method === m} onPress={() => setMethod(m)} />
          ))}
        </View>

        <TextField label={t('myRent.note')} value={note} onChangeText={setNote} placeholder={t('myRent.notePlaceholder')} />

        {error ? (
          <ThemedText variant="error" style={{ marginBottom: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? t('common.saving') : t('myRent.savePayment')} onPress={handleSave} disabled={!canSave} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipScroll: { flexGrow: 0 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});
