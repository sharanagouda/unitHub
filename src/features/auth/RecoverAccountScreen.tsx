import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet } from 'react-native';
import { signInWithCustomToken } from '@react-native-firebase/auth';
import { authInstance } from '@lib/auth';
import { recoverAccount } from '@lib/functions';
import { useTheme } from '@ui/ThemeProvider';
import { NavBar } from '@ui/components/NavBar';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { EmailAccountScreen } from './EmailAccountScreen';
import { useT } from '@i18n';

const COUNTRY_CODE = '+91';

interface Props {
  onBack: () => void;
}

/**
 * Reached from RoleSelectScreen's "Recover with phone number and PIN" link
 * (email owners use "Sign in with email" there instead). Phone + PIN → a custom token for the original uid (see
 * functions/src/recoverAccount.ts) — the counterpart to SetRecoveryScreen.
 * No navigation on success — signing in with the recovered token updates
 * the current user, and RootNavigator swaps content on its own.
 */
export function RecoverAccountScreen({ onBack }: Props) {
  const theme = useTheme();
  const t = useT();
  const [phoneDigits, setPhoneDigits] = useState('');
  const [pin, setPin] = useState('');
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useEmail, setUseEmail] = useState(false);

  const canSubmit = phoneDigits.length === 10 && pin.length === 6 && !recovering;

  // Android's Back key returns to Welcome like the arrow does — without
  // this it falls through and closes the app. The email view handles its own.
  useEffect(() => {
    if (useEmail) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!recovering) onBack();
      return true;
    });
    return () => sub.remove();
  }, [useEmail, recovering, onBack]);

  async function handleRecover() {
    setRecovering(true);
    setError(null);
    try {
      const { data } = await recoverAccount({ phone: `${COUNTRY_CODE}${phoneDigits}`, pin });
      await signInWithCustomToken(authInstance(), data.customToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('recover.error'));
    } finally {
      setRecovering(false);
    }
  }

  // The other way back in: the email + password attached to the account
  // (with "Forgot password?" for a reset link). Whichever matches signs in
  // as the original account, and its data comes back with it.
  if (useEmail) {
    return <EmailAccountScreen mode="signIn" onBack={() => setUseEmail(false)} />;
  }

  return (
    <Screen topInset>
      <NavBar title={t('recover.title')} onBack={onBack} disabled={recovering} />
      <KeyboardAwareScrollView bleedTop={false} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.lg }}>
          {t('recover.intro')}
        </ThemedText>

        <TextField
          label={t('recover.phone')}
          value={phoneDigits}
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
          label={t('recover.pin')}
          value={pin}
          onChangeText={text => setPin(text.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="123456"
        />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton
          title={recovering ? t('recover.recovering') : t('recover.submit')}
          onPress={handleRecover}
          disabled={!canSubmit}
        />

        <Pressable
          onPress={() => setUseEmail(true)}
          disabled={recovering}
          hitSlop={8}
          style={{ ...styles.center, marginTop: theme.spacing.lg }}
        >
          <ThemedText variant="label" style={{ color: theme.colors.primary }}>
            {t('recover.useEmail')}
          </ThemedText>
        </Pressable>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignSelf: 'center' },
});
