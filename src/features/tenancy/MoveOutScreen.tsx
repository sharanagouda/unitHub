import { useState } from 'react';

import { todayIST } from '@domain/dates';
import { endTenancy } from '@lib/functions';
import { endTenancyDirect } from '@lib/freePlanActions';
import { FREE_PLAN_MODE } from '@lib/plan';
import { useTheme } from '@ui/ThemeProvider';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { DateField } from '@ui/components/DateField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';

interface Props {
  route: { params: { tenancyId: string } };
  navigation: { goBack: () => void };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Ends an active tenancy — the whole write (status, moveOutDate,
 * accessExpiresAt on the tenancy, plus backfilling accessExpiresAt onto
 * every existing rentPeriod/rentPayment) happens server-side in the
 * `endTenancy` callable (functions/src/endTenancy.ts), per
 * docs/DECISIONS.md #10's "one write" requirement — this screen only
 * collects the move-out date and surfaces whatever the function decides.
 */
export function MoveOutScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const [moveOutDate, setMoveOutDate] = useState(todayIST() as string);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = DATE_RE.test(moveOutDate) && !saving;

  async function handleConfirm() {
    setSaving(true);
    setError(null);
    try {
      if (FREE_PLAN_MODE) await endTenancyDirect(route.params.tenancyId, moveOutDate);
      else await endTenancy({ tenancyId: route.params.tenancyId, moveOutDate });
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not end the tenancy. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          This ends the tenancy and frees the unit for a new tenant.
        </ThemedText>

        <DateField label="Move-out date" value={moveOutDate} onChangeText={setMoveOutDate} />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton
          title={saving ? 'Ending tenancy…' : 'Confirm move-out'}
          onPress={handleConfirm}
          disabled={!canSubmit}
        />
      </KeyboardAwareScrollView>
    </Screen>
  );
}
