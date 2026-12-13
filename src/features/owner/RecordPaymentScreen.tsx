import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { doc, setDoc } from '@react-native-firebase/firestore';
import { asPaymentId, asTenancyId, asUserId, type RentPeriodId } from '@domain/ids';
import { calendarDate, todayIST } from '@domain/dates';
import { formatINR, min, rupees, sub, ZERO, type Paise } from '@domain/money';
import { computeLedger, openRows } from '@domain/rent/ledger';
import { METHOD_LABEL } from '@domain/export/statement';
import type { Payment } from '@domain/types';
import {
  rentPaymentsByTenancy,
  rentPaymentsCol,
  rentPeriodsByTenancy,
  tenancyDocRef,
  type LedgerViewer,
} from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { authInstance } from '@lib/auth';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDecimal } from '@ui/sanitizeInput';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { DateField } from '@ui/components/DateField';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';

// Loose on purpose, same precedent as LedgerScreen: only route.params and
// navigation.goBack() are ever read, so this isn't coupled to one stack.
interface Props {
  route: { params: { tenancyId: string } };
  navigation: { goBack: () => void };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const METHODS: readonly Payment['method'][] = ['cash', 'upi', 'bank', 'other'];

function MethodChip({ method, selected, onPress }: { method: Payment['method']; selected: boolean; onPress: () => void }) {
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
        {METHOD_LABEL[method]}
      </ThemedText>
    </Pressable>
  );
}

/**
 * Simple auto-allocation (per the approved plan): the entered amount is
 * applied to the oldest pending month(s) first via `openRows` — the same
 * "rows still owing money, oldest first" helper `computeLedger` exports for
 * exactly this. Whatever's left over is recorded unallocated, which
 * `computeLedger` already surfaces as credit — no new math, this reuses
 * what that function does for an existing overpayment.
 */
export function RecordPaymentScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const tenancyId = useMemo(() => asTenancyId(route.params.tenancyId), [route.params.tenancyId]);
  const ownerUid = authInstance().currentUser?.uid;
  const ownerId = useMemo(() => (ownerUid ? asUserId(ownerUid) : null), [ownerUid]);

  const tenancyRef = useMemo(() => tenancyDocRef(tenancyId), [tenancyId]);
  const { data: tenancy, loading: tenancyLoading, error: tenancyError } = useDoc(tenancyRef);

  const viewer = useMemo<LedgerViewer | null>(() => (ownerId ? { role: 'owner', uid: ownerId } : null), [ownerId]);
  const periodsQuery = useMemo(() => (viewer ? rentPeriodsByTenancy(tenancyId, viewer) : null), [tenancyId, viewer]);
  const paymentsQuery = useMemo(() => (viewer ? rentPaymentsByTenancy(tenancyId, viewer) : null), [tenancyId, viewer]);
  const { data: periods, loading: periodsLoading, error: periodsError } = useCollection(periodsQuery);
  const { data: payments, error: paymentsError } = useCollection(paymentsQuery);

  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIST() as string);
  const [method, setMethod] = useState<Payment['method']>('cash');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Same reasoning as LedgerScreen's identical fix: payments only affects
  // which rows show as already paid, not whether we have enough to render
  // at all — gating on it too risked getting stuck on "Loading tenancy…"
  // forever if it lagged behind tenancy+periods.
  const loading = tenancyLoading || periodsLoading;
  const loadError = tenancyError ?? periodsError ?? paymentsError;

  if (loading && (!tenancy || periods.length === 0)) {
    return <CenteredMessage text="Loading tenancy…" />;
  }
  if (loadError) {
    return <CenteredMessage text={`Couldn't load this tenancy: ${loadError.message}`} />;
  }
  if (!tenancy || !ownerId) {
    return <CenteredMessage text="This tenancy no longer exists." />;
  }

  const ledger = computeLedger(periods, payments);
  const pending = openRows(ledger);

  // Captured as plain locals rather than read from `tenancy`/`ownerId`
  // inside handleSave below: those are narrowed to non-null here, but that
  // narrowing doesn't survive into a nested closure — same precedent as
  // LedgerView's `tenantName` local.
  const tenantUserId = tenancy.tenantUserId;
  const accessExpiresAt = tenancy.accessExpiresAt;
  const safeOwnerId = ownerId;

  const amountNum = Number(amount);
  const canSubmit = amountNum > 0 && DATE_RE.test(date) && !saving;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      let remaining = rupees(amountNum);
      const allocations: { rentPeriodId: RentPeriodId; amountPaise: Paise }[] = [];
      for (const row of pending) {
        if (remaining <= ZERO) break;
        const allocated = min(remaining, row.pendingPaise);
        allocations.push({ rentPeriodId: row.period.id, amountPaise: allocated });
        remaining = sub(remaining, allocated);
      }

      const trimmedNote = note.trim();
      const ref = doc(rentPaymentsCol());
      await setDoc(ref, {
        id: asPaymentId(ref.id),
        tenancyId,
        ownerId: safeOwnerId,
        tenantUserId,
        accessExpiresAt,
        amountPaise: rupees(amountNum),
        paidOn: calendarDate(date),
        method,
        ...(trimmedNote ? { note: trimmedNote } : {}),
        allocations,
      });
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record the payment. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {tenancy.tenantName}
        </ThemedText>

        {pending.length > 0 ? (
          <ThemedText variant="body" style={{ marginBottom: theme.spacing.md }}>
            {`Pending: ${formatINR(ledger.totalPendingPaise)} across ${pending.length} month${pending.length > 1 ? 's' : ''}`}
          </ThemedText>
        ) : (
          <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
            No pending months — this will be recorded as credit.
          </ThemedText>
        )}

        <TextField
          label="Amount (₹)"
          value={amount}
          onChangeText={text => setAmount(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="18000"
        />

        <DateField label="Date" value={date} onChangeText={setDate} />

        <ThemedText variant="label" style={{ marginBottom: theme.spacing.xs }}>
          Method
        </ThemedText>
        <View style={[styles.chipRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
          {METHODS.map(m => (
            <MethodChip key={m} method={m} selected={method === m} onPress={() => setMethod(m)} />
          ))}
        </View>

        <TextField label="Note (optional)" value={note} onChangeText={setNote} placeholder="NEFT from HDFC" />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? 'Saving…' : 'Save payment'} onPress={handleSave} disabled={!canSubmit} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});
