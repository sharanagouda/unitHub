import { useMemo, useState } from 'react';

import { updateDoc } from '@react-native-firebase/firestore';
import { asTenancyId } from '@domain/ids';
import { formatINR, rupees } from '@domain/money';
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
  const tenancyId = useMemo(() => asTenancyId(route.params.tenancyId), [route.params.tenancyId]);
  const ref = useMemo(() => tenancyDocRef(tenancyId), [tenancyId]);
  const { data: tenancy, loading, error: loadError } = useDoc(ref);

  const [rent, setRent] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(todayIST() as string);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (loading && !tenancy) {
    return <CenteredMessage text="Loading tenancy…" />;
  }
  if (loadError) {
    return <CenteredMessage text={`Couldn't load this tenancy: ${loadError.message}`} />;
  }
  if (!tenancy) {
    return <CenteredMessage text="This tenancy no longer exists." />;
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
      setSaveError(err instanceof Error ? err.message : 'Could not save this rent change. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {`Current rent: ${formatINR(currentRentPaise)}. This adds a new rate effective from a given date — it never changes what's already been billed.`}
        </ThemedText>

        <TextField
          label="New monthly rent (₹)"
          value={rent}
          onChangeText={text => setRent(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="19800"
        />

        <DateField label="Effective from" value={effectiveFrom} onChangeText={setEffectiveFrom} />

        {saveError ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {saveError}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? 'Saving…' : 'Save rent change'} onPress={handleSave} disabled={!canSubmit} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}
