import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { asUserId } from '@domain/ids';
import { userDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { authInstance } from '@lib/auth';
import { setRecoveryCredential } from '@lib/functions';
import { useTheme } from '@ui/ThemeProvider';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';

const COUNTRY_CODE = '+91';

interface Props {
  /** Present only when reached via normal navigation (the optional "Account
   *  recovery" entry in More, for either role) — absent when RootNavigator
   *  renders this directly for the mandatory `needsRecovery` bootstrap
   *  phase, which has no "Cancel" and no screen to go back to. */
  navigation?: { goBack: () => void };
}

/**
 * Doubles as both first-time setup (mandatory for every owner — see
 * useAuthBootstrap's `needsRecovery` phase — optional for a tenant, via
 * More) and changing an already-set credential later. Which one it is
 * isn't a prop: it reads the signed-in user's own doc and adapts its copy
 * and prefills the phone field whenever `recoveryPhone` is already there,
 * regardless of which entry point was used to reach it. Phone + PIN is
 * this app's only way back into an anonymous account once the device is
 * lost (see RecoverAccountScreen.tsx). With no `navigation` prop (the
 * mandatory path), there's no navigation on success — the bootstrap
 * listener sees `recoveryPhone` land and flips to `ready` on its own; with
 * one (reached from More), a successful save goes back there instead.
 */
export function SetRecoveryScreen({ navigation }: Props) {
  const theme = useTheme();
  const uid = authInstance().currentUser?.uid;
  const userRef = useMemo(() => (uid ? userDocRef(asUserId(uid)) : null), [uid]);
  const { data: userDoc } = useDoc(userRef);
  const existingPhone = userDoc?.recoveryPhone;
  const isChange = existingPhone !== undefined;

  const [phoneDigits, setPhoneDigits] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phone = phoneDigits ?? existingPhone?.replace(COUNTRY_CODE, '') ?? '';
  const pinsMatch = pin.length === 6 && pin === confirmPin;
  const canSubmit = phone.length === 10 && pinsMatch && !saving;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await setRecoveryCredential({ phone: `${COUNTRY_CODE}${phone}`, pin });
      navigation?.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="title" style={{ marginBottom: theme.spacing.md }}>
          {isChange ? 'Update your recovery PIN' : 'Secure your account'}
        </ThemedText>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.lg }}>
          {isChange
            ? "You'll need to enter a new PIN below (and the phone number, even if it isn't changing) — nothing is pre-filled for security."
            : "Set a phone number and PIN now — it's the only way back in if you ever lose this device. Nothing is verified or sent anywhere; they're just yours to remember."}
        </ThemedText>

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
          label="6-digit PIN"
          value={pin}
          onChangeText={text => setPin(text.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="123456"
        />

        <TextField
          label="Confirm PIN"
          value={confirmPin}
          onChangeText={text => setConfirmPin(text.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="123456"
        />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? 'Saving…' : 'Save'} onPress={handleSave} disabled={!canSubmit} />
        {navigation ? (
          <View style={{ marginTop: theme.spacing.sm }}>
            <ThemedButton title="Cancel" onPress={navigation.goBack} variant="secondary" disabled={saving} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
