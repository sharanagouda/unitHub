import { useLayoutEffect, useMemo, useState } from 'react';

import { updateDoc } from '@react-native-firebase/firestore';
import { calendarDate } from '@domain/dates';
import { DateField } from '@ui/components/DateField';
import { asTenancyId } from '@domain/ids';
import { rupees, type Paise } from '@domain/money';
import { tenancyDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDecimal, sanitizeDigits } from '@ui/sanitizeInput';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';

interface Props {
  route: { params: { tenancyId: string } };
  navigation: { goBack: () => void; setOptions: (options: { title: string }) => void };
}

const COUNTRY_CODE = '+91';

function rupeeString(p: Paise): string {
  return (p / 100).toFixed(2).replace(/\.00$/, '');
}

/**
 * Fixes a typo'd name/phone/due-day/deposit after the fact —
 * AddTenantScreen only ever creates. Rent is excluded on purpose: it isn't
 * a scalar to overwrite, a change goes through AddRentChangeScreen's
 * revision history instead (docs/DECISIONS.md #3).
 */
export function EditTenantScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const tenancyId = useMemo(() => asTenancyId(route.params.tenancyId), [route.params.tenancyId]);
  const ref = useMemo(() => tenancyDocRef(tenancyId), [tenancyId]);
  const { data: tenancy, loading, error: loadError } = useDoc(ref);

  useLayoutEffect(() => {
    navigation.setOptions({ title: 'Edit tenant' });
  }, [navigation]);

  const [tenantName, setTenantName] = useState<string | null>(null);
  const [phoneDigits, setPhoneDigits] = useState<string | null>(null);
  const [dueDay, setDueDay] = useState<string | null>(null);
  const [deposit, setDeposit] = useState<string | null>(null);
  const [agreementEnd, setAgreementEnd] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (loading && !tenancy) {
    return <CenteredMessage text="Loading tenant…" />;
  }
  if (loadError) {
    return <CenteredMessage text={`Couldn't load this tenant: ${loadError.message}`} />;
  }
  if (!tenancy) {
    return <CenteredMessage text="This tenancy no longer exists." />;
  }

  const name = tenantName ?? tenancy.tenantName;
  const phone = phoneDigits ?? tenancy.tenantPhone.replace(`${COUNTRY_CODE}`, '');
  const due = dueDay ?? String(tenancy.dueDay);
  const depositValue = deposit ?? rupeeString(tenancy.depositPaise);
  const agreementEndValue = agreementEnd ?? tenancy.agreementEndDate ?? '';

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
    !saving;

  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    try {
      await updateDoc(ref, {
        tenantName: name.trim(),
        tenantPhone: `${COUNTRY_CODE}${phone}`,
        dueDay: dueDayNum,
        depositPaise: rupees(depositNum),
        agreementEndDate: agreementEndValue ? calendarDate(agreementEndValue) : null,
      });
      navigation.goBack();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save these details. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextField label="Tenant name" value={name} onChangeText={setTenantName} placeholder="Full name" />

        <TextField
          label="Phone number"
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
          label="Rent due day of month"
          value={due}
          onChangeText={text => setDueDay(sanitizeDigits(text))}
          keyboardType="number-pad"
          maxLength={2}
        />

        <TextField
          label="Security deposit (₹)"
          value={depositValue}
          onChangeText={text => setDeposit(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="54000"
        />

        {/* Renewed? Move the end date on and the Home reminder clears. */}
        <DateField label="Agreement ends (optional)" value={agreementEndValue} onChangeText={setAgreementEnd} />

        {saveError ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {saveError}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? 'Saving…' : 'Save changes'} onPress={handleSave} disabled={!canSubmit} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}
