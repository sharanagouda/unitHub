import { useState } from 'react';

import { voidPayment } from '@lib/functions';
import { voidPaymentDirect } from '@lib/freePlanActions';
import { FREE_PLAN_MODE } from '@lib/plan';
import { useTheme } from '@ui/ThemeProvider';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';

interface Props {
  route: { params: { paymentId: string } };
  navigation: { goBack: () => void };
}

/**
 * Corrects a wrongly-entered payment by voiding it — the whole write
 * (marking the payment voided, plus the auditEvents entry) happens
 * server-side in the `voidPayment` callable (functions/src/voidPayment.ts),
 * same "one write, server-controlled" shape as MoveOutScreen/endTenancy.
 * The owner re-records the correct amount separately, through the existing
 * Record Payment flow — this screen only ever marks the bad entry voided.
 */
export function VoidPaymentScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = reason.trim().length > 0 && !saving;

  async function handleVoid() {
    setSaving(true);
    setError(null);
    try {
      if (FREE_PLAN_MODE) await voidPaymentDirect(route.params.paymentId, reason);
      else await voidPayment({ paymentId: route.params.paymentId, reason: reason.trim() });
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not void this payment. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          This marks the payment voided — it's never edited or deleted, just excluded from the balance. Once voided,
          record the correct payment separately.
        </ThemedText>

        <TextField label="Reason" value={reason} onChangeText={setReason} placeholder="Entered against the wrong month" />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? 'Voiding…' : 'Void payment'} onPress={handleVoid} disabled={!canSubmit} variant="danger" />
      </KeyboardAwareScrollView>
    </Screen>
  );
}
