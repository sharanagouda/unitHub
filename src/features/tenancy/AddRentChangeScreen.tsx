import { useMemo, useState } from 'react';

import { updateDoc } from '@react-native-firebase/firestore';
import { asTenancyId } from '@domain/ids';
import { formatMoney, rupees } from '@domain/money';
import { rentOn } from '@domain/rent/periods';
import { calendarDate, todayIST } from '@domain/dates';
import { tenancyDocRef } from '@data/refs';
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
import { useT } from '@i18n';

interface Props {
  route: { params: { tenancyId: string } };
  navigation: { goBack: () => void };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Appends a new entry to `rentRevisions` — never recomputes or touches an
 * already-generated `RentPeriod` (per docs/DECISIONS.md #3): closed periods
 * keep whatever rate was in force when they were created, and `rentOn`
 * already picks up the new rate for any period generated after the
 * effective date.
 */
export function AddRentChangeScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const t = useT();
  const tenancyId = useMemo(() => asTenancyId(route.params.tenancyId), [route.params.tenancyId]);
  const ref = useMemo(() => tenancyDocRef(tenancyId), [tenancyId]);
  const { data: tenancy, loading, error: loadError } = useDoc(ref);

  const [rent, setRent] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(todayIST() as string);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (loading && !tenancy) {
    return <CenteredMessage text={t('rentChangeForm.loading')} />;
  }
  if (loadError) {
    return <CenteredMessage text={t('rentChangeForm.loadError', { error: loadError.message })} />;
  }
  if (!tenancy) {
    return <CenteredMessage text={t('common.tenancyGone')} />;
  }

  const currentRentPaise = rentOn(tenancy, todayIST());
  const rentNum = Number(rent);
  const canSubmit =
    rentNum > 0 &&
    DATE_RE.test(effectiveFrom) &&
    effectiveFrom >= tenancy.moveInDate &&
    !saving;

  async function handleSave() {
    if (!tenancy) return;
    setSaving(true);
    setSaveError(null);
    try {
      await updateDoc(ref, {
        rentRevisions: [...tenancy.rentRevisions, { effectiveFrom: calendarDate(effectiveFrom), rentPaise: rupees(rentNum) }],
      });
      navigation.goBack();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t('rentChangeForm.saveError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {t('rentChangeForm.intro', { amount: formatMoney(currentRentPaise) })}
        </ThemedText>

        <TextField
          label={t('rentChangeForm.newRent')}
          value={rent}
          onChangeText={text => setRent(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="19800"
        />

        <DateField label={t('rentChangeForm.effective')} value={effectiveFrom} onChangeText={setEffectiveFrom} />

        {saveError ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {saveError}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? t('common.saving') : t('rentChangeForm.save')} onPress={handleSave} disabled={!canSubmit} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}
