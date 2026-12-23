import { useLayoutEffect, useMemo, useState } from 'react';

import { updateDoc } from '@react-native-firebase/firestore';
import { calendarDate, formatCalendarDate, todayIST, type CalendarDate } from '@domain/dates';
import { planMoveInChange } from '@domain/rent/moveIn';
import { saveMoveInChange } from '@data/saveMoveIn';
import { useCollection } from '@data/hooks/useCollection';
import { DateField } from '@ui/components/DateField';
import { asTenancyId, asUserId } from '@domain/ids';
import { rupees, type Paise } from '@domain/money';
import { rentPaymentsByTenancy, rentPeriodsByTenancy, tenancyDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDecimal, sanitizeDigits } from '@ui/sanitizeInput';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';

interface Props {
  route: { params: { tenancyId: string } };
  navigation: { goBack: () => void; setOptions: (options: { title: string }) => void };
}

const COUNTRY_CODE = '+91';

function rupeeString(p: Paise): string {
  return (p / 100).toFixed(2).replace(/\.00$/, '');
}

function parseDate(text: string): CalendarDate | null {
  try {
    return calendarDate(text);
  } catch {
    return null;
  }
}

/**
 * Fixes a typo'd name/phone/due-day/deposit/move-in date after the fact —
 * AddTenantScreen only ever creates. Rent is excluded on purpose: it isn't
 * a scalar to overwrite, a change goes through AddRentChangeScreen's
 * revision history instead (docs/DECISIONS.md #3).
 */
export function EditTenantScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const t = useT();
  const tenancyId = useMemo(() => asTenancyId(route.params.tenancyId), [route.params.tenancyId]);
  const ref = useMemo(() => tenancyDocRef(tenancyId), [tenancyId]);
  const { data: tenancy, loading, error: loadError } = useDoc(ref);
  // Months and payments, for a move-in correction (@domain/rent/moveIn).
  const ownerUid = tenancy?.ownerId;
  const viewer = useMemo(() => (ownerUid ? { role: 'owner' as const, uid: asUserId(ownerUid) } : null), [ownerUid]);
  const { data: periods, loading: periodsLoading } = useCollection(
    useMemo(() => (viewer ? rentPeriodsByTenancy(tenancyId, viewer) : null), [tenancyId, viewer]),
  );
  const { data: payments, loading: paymentsLoading } = useCollection(
    useMemo(() => (viewer ? rentPaymentsByTenancy(tenancyId, viewer) : null), [tenancyId, viewer]),
  );

  useLayoutEffect(() => {
    navigation.setOptions({ title: t('tenantForm.editTitle') });
  }, [navigation, t]);

  const [tenantName, setTenantName] = useState<string | null>(null);
  const [phoneDigits, setPhoneDigits] = useState<string | null>(null);
  const [dueDay, setDueDay] = useState<string | null>(null);
  const [deposit, setDeposit] = useState<string | null>(null);
  const [agreementEnd, setAgreementEnd] = useState<string | null>(null);
  const [moveIn, setMoveIn] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (loading && !tenancy) {
    return <CenteredMessage text={t('tenantForm.loading')} />;
  }
  if (loadError) {
    return <CenteredMessage text={t('tenantForm.loadError', { error: loadError.message })} />;
  }
  if (!tenancy) {
    return <CenteredMessage text={t('common.tenancyGone')} />;
  }

  const name = tenantName ?? tenancy.tenantName;
  const phone = phoneDigits ?? tenancy.tenantPhone.replace(`${COUNTRY_CODE}`, '');
  const due = dueDay ?? String(tenancy.dueDay);
  const depositValue = deposit ?? rupeeString(tenancy.depositPaise);
  const agreementEndValue = agreementEnd ?? tenancy.agreementEndDate ?? '';
  const moveInValue = moveIn ?? tenancy.moveInDate;
  const moveInDate = parseDate(moveInValue);
  const moveInChanged = moveInDate !== null && moveInDate !== tenancy.moveInDate;

  const dueDayNum = Number(due);
  const depositNum = Number(depositValue);
  const canSubmit =
    name.trim().length > 0 &&
    phone.length === 10 &&
    Number.isInteger(dueDayNum) &&
    dueDayNum >= 1 &&
    dueDayNum <= 31 &&
    Number.isFinite(depositNum) &&
    depositNum >= 0 &&
    moveInDate !== null &&
    !(moveInChanged && (periodsLoading || paymentsLoading)) &&
    !saving;

  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    try {
      const fields = {
        tenantName: name.trim(),
        tenantPhone: `${COUNTRY_CODE}${phone}`,
        dueDay: dueDayNum,
        depositPaise: rupees(depositNum),
        agreementEndDate: agreementEndValue ? calendarDate(agreementEndValue) : null,
      };
      if (moveInChanged && tenancy && moveInDate) {
        // Plan against the saved due day: a due-day edit applies from here on.
        const plan = planMoveInChange(tenancy, periods, payments, moveInDate, todayIST());
        if (!plan.ok) {
          setSaveError(plan.reason);
          return;
        }
        await saveMoveInChange(tenancyId, plan, fields);
      } else {
        await updateDoc(ref, fields);
      }
      navigation.goBack();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t('tenantForm.saveError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextField label={t('tenantForm.name')} value={name} onChangeText={setTenantName} placeholder={t('tenantForm.namePlaceholder')} />

        <TextField
          label={t('tenantForm.phone')}
          value={phone}
          onChangeText={text => setPhoneDigits(text.replace(/\D/g, '').slice(0, 10))}
          keyboardType="number-pad"
          maxLength={10}
          placeholder="98765 43210"
          prefix={
            <ThemedText variant="body" style={{ marginRight: theme.spacing.sm }}>
              {COUNTRY_CODE}
            </ThemedText>
          }
        />

        <TextField
          label={t('tenantForm.dueDay')}
          value={due}
          onChangeText={text => setDueDay(sanitizeDigits(text))}
          keyboardType="number-pad"
          maxLength={2}
        />

        <TextField
          label={t('tenantForm.deposit')}
          value={depositValue}
          onChangeText={text => setDeposit(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="54000"
        />

        {/* A wrong move-in date can be corrected: the first month's dates and
            rent are redone, and unpaid months outside the new dates go. */}
        <DateField label={t('tenantForm.moveIn')} value={moveInValue} onChangeText={setMoveIn} />
        {moveInChanged ? (
          <ThemedText variant="muted" style={{ marginBottom: theme.spacing.sm }}>
            {t('tenantForm.moveInChanged', { new: formatCalendarDate(moveInDate), old: formatCalendarDate(tenancy.moveInDate) })}
          </ThemedText>
        ) : null}

        {/* Renewed? Move the end date on and the Home reminder clears. */}
        <DateField label={t('tenantForm.agreementEnds')} value={agreementEndValue} onChangeText={setAgreementEnd} />

        {saveError ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {saveError}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? t('common.saving') : t('tenantForm.saveChanges')} onPress={handleSave} disabled={!canSubmit} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}
