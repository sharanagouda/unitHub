import { useState } from 'react';

import { FREE_LINK_CODE_LENGTH, redeemLinkCodeDirect } from '@lib/freePlanActions';
import { redeemLinkCode } from '@lib/functions';
import { FREE_PLAN_MODE } from '@lib/plan';
import { useTheme } from '@ui/ThemeProvider';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';

interface Props {
  navigation: { goBack: () => void };
}

// Free-plan codes are longer: they're looked up client-side, so they need
// more guessing resistance than the rate-limited callable's (DECISIONS #24).
const CODE_LENGTH = FREE_PLAN_MODE ? FREE_LINK_CODE_LENGTH : 6;

/**
 * Redeems a code an owner generated (TenantLinksScreen) for one of their
 * unclaimed tenancies — the free-of-cost replacement for the phone-invite
 * claim flow. Reachable both from TenantHomeScreen's empty state (first
 * link) and its persistent "Link another property" action (every link
 * after the first — docs/tenant-claim.md's "one phone, two units" case,
 * now reached by code instead of a second invite link).
 */
export function RedeemCodeScreen({ navigation }: Props) {
  const theme = useTheme();
  const t = useT();
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = code.length === CODE_LENGTH && !saving;

  async function handleRedeem() {
    setSaving(true);
    setError(null);
    try {
      if (FREE_PLAN_MODE) await redeemLinkCodeDirect(code);
      else await redeemLinkCode({ code });
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('redeem.error'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {t('redeem.intro')}
        </ThemedText>

        <TextField
          label={t('redeem.code')}
          value={code}
          onChangeText={text => setCode(text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH))}
          placeholder={FREE_PLAN_MODE ? 'A3F9K2QX' : 'A3F9K2'}
          maxLength={CODE_LENGTH}
          autoFocus
        />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? t('redeem.linking') : t('redeem.link')} onPress={handleRedeem} disabled={!canSubmit} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}
