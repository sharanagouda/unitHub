import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { addMonthsToKey, periodKeyLabel, todayIST, toPeriodKey, type PeriodKey } from '@domain/dates';
import { asTenancyId, asUserId } from '@domain/ids';
import { formatINR, rupees } from '@domain/money';
import {
  addCharge,
  changeChargeFrom,
  chargeTerms,
  splitByCurrent,
  stopChargeFrom,
  type RecurringCharge,
} from '@domain/rent/charges';
import { collectingPeriodKey, tenancyCollection } from '@domain/rent/collection';
import { rentPeriodsByTenancy, tenancyDocRef } from '@data/refs';
import { newChargeId, saveTenancyCharges } from '@data/saveCharges';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { authInstance } from '@lib/auth';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDecimal } from '@ui/sanitizeInput';
import { Card } from '@ui/components/Card';
import { Icon } from '@ui/components/Icon';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { ListRow } from '@ui/components/ListRow';
import { Screen } from '@ui/components/Screen';
import { SegmentedControl } from '@ui/components/SegmentedControl';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';

interface Props {
  route: { params: { tenancyId: string; monthKey?: string } };
}

type Form = { kind: 'add' } | { kind: 'change'; charge: RecurringCharge } | { kind: 'stop'; charge: RecurringCharge };

const QUICK_LABELS = ['Maintenance', 'Water', 'Parking'] as const;
const FREQUENCY_OPTIONS: ReadonlyArray<{ value: 'monthly' | 'once'; label: string }> = [
  { value: 'monthly', label: 'Every month' },
  { value: 'once', label: 'One month' },
];

function MonthStepper({
  value,
  min,
  max,
  onChange,
}: {
  value: PeriodKey;
  min: PeriodKey;
  max: PeriodKey;
  onChange: (k: PeriodKey) => void;
}) {
  const theme = useTheme();
  const step = (n: number) => {
    const next = addMonthsToKey(value, n);
    if (next >= min && next <= max) onChange(next);
  };
  return (
    <View style={[styles.stepper, { borderColor: theme.colors.border }]}>
      <Pressable onPress={() => step(-1)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Previous month">
        <Icon name="back" size={20} color={value > min ? theme.colors.primary : theme.colors.border} />
      </Pressable>
      <ThemedText variant="body">{periodKeyLabel(value)}</ThemedText>
      <Pressable
        onPress={() => step(1)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Next month"
        style={styles.flip}
      >
        <Icon name="back" size={20} color={value < max ? theme.colors.primary : theme.colors.border} />
      </Pressable>
    </View>
  );
}

/**
 * A tenancy's agreed charges on top of rent (@domain/rent/charges): add one
 * (every month, or one month only), change its amount from a month, or stop
 * it. Saving also updates the months already written (@data/saveCharges).
 * Owner-only — reached from the Ledger.
 */
export function ChargesScreen({ route }: Props) {
  const theme = useTheme();
  const tenancyId = useMemo(() => asTenancyId(route.params.tenancyId), [route.params.tenancyId]);
  const uid = authInstance().currentUser?.uid ?? '';
  const { data: tenancy, loading } = useDoc(useMemo(() => tenancyDocRef(tenancyId), [tenancyId]));
  const { data: periods, loading: periodsLoading } = useCollection(
    useMemo(() => rentPeriodsByTenancy(tenancyId, { role: 'owner', uid: asUserId(uid) }), [tenancyId, uid]),
  );

  const initialMonth = route.params.monthKey as PeriodKey | undefined;
  const [form, setForm] = useState<Form | null>(initialMonth ? { kind: 'add' } : null);
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<'monthly' | 'once'>(initialMonth ? 'once' : 'monthly');
  const [month, setMonth] = useState<PeriodKey | undefined>(initialMonth);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading && !tenancy) return <CenteredMessage text="Loading…" />;
  if (!tenancy) return <CenteredMessage text="This tenancy no longer exists." />;

  const charges = tenancy.charges ?? [];
  const today = todayIST();
  const minMonth = toPeriodKey(tenancy.moveInDate);
  const maxMonth = tenancy.moveOutDate ? toPeriodKey(tenancy.moveOutDate) : addMonthsToKey(toPeriodKey(today), 12);
  const clamp = (k: PeriodKey) => (k < minMonth ? minMonth : k > maxMonth ? maxMonth : k);
  const defaultMonth = clamp(collectingPeriodKey(today, tenancyCollection(tenancy)));
  const formMonth = month ?? defaultMonth;
  const { current, past } = splitByCurrent(charges, toPeriodKey(today));

  function open(next: Form) {
    setForm(next);
    setError(null);
    setMonth(next.kind === 'add' ? undefined : clamp(next.charge.fromKey > defaultMonth ? next.charge.fromKey : defaultMonth));
    setAmount(next.kind === 'change' ? String(next.charge.amountPaise / 100) : '');
    setLabel('');
    setFrequency('monthly');
  }

  const amountNum = Number(amount);
  const canSave =
    !saving &&
    !periodsLoading &&
    form !== null &&
    (form.kind === 'stop' || amountNum > 0) &&
    (form.kind !== 'add' || label.trim().length > 0);

  async function save() {
    if (!tenancy || !form) return;
    let next: RecurringCharge[];
    if (form.kind === 'add') {
      next = addCharge(charges, {
        id: newChargeId(),
        label: label.trim(),
        amountPaise: rupees(amountNum),
        fromKey: formMonth,
        ...(frequency === 'once' ? { toKey: formMonth } : {}),
      });
    } else if (form.kind === 'change') {
      next = changeChargeFrom(charges, form.charge.id, formMonth, rupees(amountNum), newChargeId());
    } else {
      next = stopChargeFrom(charges, form.charge.id, formMonth);
    }
    setSaving(true);
    setError(null);
    try {
      await saveTenancyCharges(tenancy, periods, next);
      setForm(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  }

  /** What saving will do, in words, under the form. */
  function effect(): string {
    if (!form) return '';
    const m = periodKeyLabel(formMonth);
    if (form.kind === 'add') {
      return frequency === 'once' ? `Added to ${m} rent only.` : `Added to every month's rent from ${m}.`;
    }
    const c = form.charge;
    if (form.kind === 'change') {
      return formMonth <= c.fromKey
        ? `Corrects ${c.label} for every month it applies to.`
        : `${m} onwards. Earlier months keep ${formatINR(c.amountPaise)}.`;
    }
    return formMonth <= c.fromKey ? `Removes ${c.label} from every month.` : `No ${c.label} from ${m}. Earlier months keep it.`;
  }

  const formTitle =
    form?.kind === 'add' ? 'Add a charge' : form?.kind === 'change' ? `Change ${form.charge.label}` : form ? `Stop ${form.charge.label}` : '';

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {`Charges on top of ${tenancy.tenantName}'s rent, such as maintenance or a fixed water charge. If water is included in the rent, don't add it here.`}
        </ThemedText>

        {form ? (
          <Card>
            <ThemedText variant="subtitle" style={{ marginBottom: theme.spacing.sm }}>
              {formTitle}
            </ThemedText>
            {form.kind === 'add' ? (
              <>
                <View style={[styles.chipRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.sm }]}>
                  {QUICK_LABELS.map(l => (
                    <Pressable
                      key={l}
                      onPress={() => setLabel(l)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: label === l ? theme.colors.primary : theme.colors.surface,
                          borderColor: label === l ? theme.colors.primary : theme.colors.border,
                        },
                      ]}
                    >
                      <ThemedText variant="label" style={{ color: label === l ? theme.colors.onPrimary : theme.colors.text }}>
                        {l}
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>
                <TextField label="Name" value={label} onChangeText={setLabel} placeholder="Maintenance" />
                <View style={{ marginBottom: theme.spacing.md }}>
                  <SegmentedControl options={FREQUENCY_OPTIONS} value={frequency} onChange={setFrequency} />
                </View>
              </>
            ) : null}
            {form.kind !== 'stop' ? (
              <TextField
                label={form.kind === 'change' ? 'New amount (₹)' : 'Amount (₹)'}
                value={amount}
                onChangeText={t => setAmount(sanitizeDecimal(t))}
                keyboardType="decimal-pad"
                placeholder="500"
              />
            ) : null}
            <ThemedText variant="label" style={{ marginBottom: theme.spacing.xs }}>
              {form.kind === 'add' && frequency === 'once' ? 'Month' : 'From'}
            </ThemedText>
            <MonthStepper value={formMonth} min={minMonth} max={maxMonth} onChange={setMonth} />
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.sm }}>
              {effect()}
            </ThemedText>
            {error ? <ThemedText variant="error">{error}</ThemedText> : null}
            <View style={[styles.row, { gap: theme.spacing.sm, marginTop: theme.spacing.md }]}>
              <View style={styles.flex}>
                <ThemedButton title="Cancel" onPress={() => setForm(null)} variant="secondary" />
              </View>
              <View style={styles.flex}>
                <ThemedButton
                  title={saving ? 'Saving…' : form.kind === 'stop' ? 'Stop charge' : 'Save'}
                  onPress={save}
                  disabled={!canSave}
                  {...(form.kind === 'stop' ? { variant: 'danger' as const } : {})}
                />
              </View>
            </View>
          </Card>
        ) : (
          <ThemedButton title="+ Add charge" onPress={() => open({ kind: 'add' })} />
        )}

        <ThemedText variant="subtitle" style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm }}>
          Current charges
        </ThemedText>
        {current.length === 0 ? (
          <ThemedText variant="muted">None — rent only.</ThemedText>
        ) : (
          current.map(c => (
            <ListRow
              key={c.id}
              title={c.label}
              subtitle={chargeTerms(c)}
              trailing={
                <View style={[styles.row, { gap: theme.spacing.md }]}>
                  {c.toKey !== c.fromKey ? (
                    <Pressable onPress={() => open({ kind: 'change', charge: c })} hitSlop={8} accessibilityRole="button">
                      <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                        Change
                      </ThemedText>
                    </Pressable>
                  ) : null}
                  <Pressable onPress={() => open({ kind: 'stop', charge: c })} hitSlop={8} accessibilityRole="button">
                    <ThemedText variant="label" style={{ color: theme.colors.danger }}>
                      {c.toKey === c.fromKey ? 'Remove' : 'Stop'}
                    </ThemedText>
                  </Pressable>
                </View>
              }
            />
          ))
        )}

        {past.length > 0 ? (
          <>
            <ThemedText variant="subtitle" style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm }}>
              Earlier
            </ThemedText>
            {past.map(c => (
              <ListRow key={c.id} title={c.label} subtitle={chargeTerms(c)} />
            ))}
          </>
        ) : null}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  flip: { transform: [{ scaleX: -1 }] },
});
