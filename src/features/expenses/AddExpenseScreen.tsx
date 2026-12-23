import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { asUserId } from '@domain/ids';
import { calendarDate, todayIST, type PeriodKey } from '@domain/dates';
import { rupees } from '@domain/money';
import { periodForMonth, splitEvenly, splitMonthOptions } from '@domain/rent/splitBill';
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, type ExpenseCategory } from '@data/schemas/expense';
import { propertiesByOwner, rentPeriodsByOwner, tenanciesByOwner, unitsByOwner } from '@data/refs';
import { saveExpense } from '@data/saveExpense';
import { useCollection } from '@data/hooks/useCollection';
import { useRentCollection } from '@data/hooks/useRentCollection';
import { authInstance } from '@lib/auth';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDecimal } from '@ui/sanitizeInput';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { DateField } from '@ui/components/DateField';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { SplitWithTenants } from './SplitWithTenants';
import { useT } from '@i18n';

// Loose on purpose, same precedent as AddTenantScreen: this screen only ever
// calls navigation.goBack(), so it isn't coupled to its stack's full params.
interface Props {
  navigation: { goBack: () => void };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function CategoryChip({ category, selected, onPress }: { category: ExpenseCategory; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  const t = useT();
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
        {t(`expenseCategory.${category}`)}
      </ThemedText>
    </Pressable>
  );
}

/** An owner's own out-of-pocket cost — see expense.ts's doc comment on why
 *  this is a separate collection from RentPeriod.lineItems[]. With "Split
 *  with tenants" on, each chosen tenant's share is also added to their rent
 *  for the month (@domain/rent/splitBill, @data/saveExpense). */
export function AddExpenseScreen({ navigation }: Props) {
  const theme = useTheme();
  const t = useT();
  const [category, setCategory] = useState<ExpenseCategory>('repairs');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIST() as string);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // --- Split with tenants -------------------------------------------------
  const ownerUid = authInstance().currentUser?.uid ?? '';
  const ownerId = useMemo(() => asUserId(ownerUid), [ownerUid]);
  const rentCollection = useRentCollection(ownerUid);
  const [splitOn, setSplitOn] = useState(false);
  const [splitPropertyId, setSplitPropertyId] = useState<string | undefined>(undefined);
  const [splitMonth, setSplitMonth] = useState<PeriodKey | undefined>(undefined);
  // Everyone eligible starts ticked; this holds the ones unticked.
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  // Subscribed only while splitting.
  const { data: properties } = useCollection(useMemo(() => (splitOn ? propertiesByOwner(ownerId) : null), [splitOn, ownerId]));
  const { data: units } = useCollection(useMemo(() => (splitOn ? unitsByOwner(ownerId) : null), [splitOn, ownerId]));
  const { data: tenancies, loading: tenanciesLoading } = useCollection(
    useMemo(() => (splitOn ? tenanciesByOwner(ownerId) : null), [splitOn, ownerId]),
  );
  const { data: periods, loading: periodsLoading } = useCollection(
    useMemo(() => (splitOn ? rentPeriodsByOwner(ownerId) : null), [splitOn, ownerId]),
  );

  const today = todayIST();
  const monthOptions = splitMonthOptions(today, rentCollection);
  const monthKey = splitMonth ?? monthOptions[0]!;
  const unitOf = (unitId: string) => units.find(u => u.id === unitId);
  const active = tenancies.filter(tn => tn.status === 'active');
  const splitProperties = properties
    .filter(p => p.status === 'active' && active.some(tn => unitOf(tn.unitId)?.propertyId === p.id))
    .map(p => ({ id: p.id, name: p.name }));
  const propertyId = splitProperties.find(p => p.id === splitPropertyId)?.id ?? splitProperties[0]?.id;
  const eligible = active
    .filter(tn => unitOf(tn.unitId)?.propertyId === propertyId && periodForMonth(tn, periods, monthKey, today))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const chosen = eligible.filter(tn => !unticked.has(tn.id));
  const amountNum = Number(amount);
  // Same order and math as planBillSplit, so the preview matches what's saved.
  const shares = amountNum > 0 ? splitEvenly(rupees(amountNum), chosen.length) : [];
  const splitRows = eligible.map(tn => {
    const label = unitOf(tn.unitId)?.label;
    const i = chosen.indexOf(tn);
    const share = i >= 0 ? shares[i] : undefined;
    return {
      tenancyId: tn.id,
      title: label ? t('addExpense.unitRow', { name: tn.tenantName, unit: label }) : tn.tenantName,
      selected: i >= 0,
      ...(share !== undefined ? { sharePaise: share } : {}),
    };
  });
  // Waits for the stored periods: planning against a half-loaded list would
  // re-create (and overwrite) a period that already exists.
  const splitReady = !splitOn || (!tenanciesLoading && !periodsLoading && chosen.length > 0);

  function toggleTenant(tenancyId: string) {
    setUnticked(prev => {
      const next = new Set(prev);
      if (next.has(tenancyId)) next.delete(tenancyId);
      else next.add(tenancyId);
      return next;
    });
  }

  const canSubmit = amountNum > 0 && DATE_RE.test(date) && !saving && splitReady;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      if (!ownerUid) throw new Error(t('common.notSignedIn'));

      const trimmedNote = note.trim();
      await saveExpense({
        ownerId,
        category,
        amountPaise: rupees(amountNum),
        date: calendarDate(date),
        ...(trimmedNote ? { note: trimmedNote } : {}),
        ...(splitOn
          ? {
              split: {
                tenancies: chosen,
                periods,
                monthKey,
                label: trimmedNote || EXPENSE_CATEGORY_LABEL[category],
                today,
              },
            }
          : {}),
      });
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('addExpense.error'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="label" style={{ marginBottom: theme.spacing.xs }}>
          {t('common.category')}
        </ThemedText>
        <View style={[styles.chipRow, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
          {EXPENSE_CATEGORIES.map(c => (
            <CategoryChip key={c} category={c} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </View>

        <TextField
          label={t('common.amount')}
          value={amount}
          onChangeText={text => setAmount(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="500"
        />

        <DateField label={t('common.date')} value={date} onChangeText={setDate} />

        <TextField
          label={splitOn ? t('addExpense.noteForTenants') : t('common.noteOptional')}
          value={note}
          onChangeText={setNote}
          placeholder={splitOn ? t('addExpense.placeholderSplit') : t('addExpense.placeholderNote')}
        />

        <View style={[styles.switchRow, { marginTop: theme.spacing.md }]}>
          <ThemedText variant="body">{t('addExpense.splitWithTenants')}</ThemedText>
          <Switch
            value={splitOn}
            onValueChange={setSplitOn}
            accessibilityLabel={t('addExpense.splitWithTenants')}
            trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
          />
        </View>
        {splitOn ? (
          <SplitWithTenants
            properties={splitProperties}
            propertyId={propertyId}
            onPropertyChange={id => {
              setSplitPropertyId(id);
              setUnticked(new Set());
            }}
            months={monthOptions}
            monthKey={monthKey}
            onMonthChange={setSplitMonth}
            rows={splitRows}
            onToggle={toggleTenant}
            shares={shares}
          />
        ) : null}
        {/* Room between the split (or its switch) and the Save button. */}
        <View style={{ height: theme.spacing.xl }} />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton
          title={saving ? t('common.saving') : splitOn ? t('addExpense.saveAndSplit') : t('addExpense.save')}
          onPress={handleSave}
          disabled={!canSubmit}
        />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});
