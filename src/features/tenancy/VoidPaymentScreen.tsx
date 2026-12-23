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
import { useT } from '@i18n';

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
  const t = useT();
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
      setError(err instanceof Error ? err.message : t('void.error'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {t('void.intro')}
        </ThemedText>

        <TextField label={t('void.reason')} value={reason} onChangeText={setReason} placeholder={t('void.reasonPlaceholder')} />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? t('void.voiding') : t('void.submit')} onPress={handleVoid} disabled={!canSubmit} variant="danger" />
      </KeyboardAwareScrollView>
    </Screen>
  );
}
