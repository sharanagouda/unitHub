import { useEffect, useMemo, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { asUserId } from '@domain/ids';
import { userDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { authInstance } from '@lib/auth';
import { setDoc } from '@react-native-firebase/firestore';
import { friendlyAuthError } from '@lib/authErrors';
import { MIN_PASSWORD_LENGTH, attachEmailToCurrentAccount, isValidEmail, normalizeEmail } from '@lib/emailAccount';
import { setRecoveryCredential } from '@lib/functions';
import { useTheme } from '@ui/ThemeProvider';
import { NavBar } from '@ui/components/NavBar';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';

const COUNTRY_CODE = '+91';

interface Props {
  /** Present only when reached via normal navigation (the optional "Account
   *  recovery" entry in More, or a tenant's "Become an owner too") — absent
   *  when rendered outside a navigator (RoleSelectScreen, or RootNavigator's
   *  mandatory `needsRecovery` phase). */
  navigation?: { goBack: () => void };
  /** Outside a navigator, a way back to whatever rendered this — e.g.
   *  RoleSelectScreen's role choice. Takes precedence over `navigation`.
   *  Also wired to the Android hardware back button. Absent only for the
   *  mandatory `needsRecovery` phase, which has nowhere to go back to. */
  onBack?: () => void;
  /** Saving also grants the owner role, in the same server write (see
   *  functions/src/setRecoveryCredential.ts) — so backing out before Save
   *  leaves the account's role untouched. */
  becomeOwner?: boolean;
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
export function SetRecoveryScreen({ navigation, onBack, becomeOwner = false }: Props) {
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

  // Optional second way back in: an email + password on the same account
  // (recover via "Use email and password instead"). Offered only while the
  // account has no email; `emailAttached` remembers a successful attach if
  // the PIN save after it fails, so a retry doesn't try to link it twice.
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailAttached, setEmailAttached] = useState(false);
  const offerEmail = !authInstance().currentUser?.email && !emailAttached;
  const wantsEmail = offerEmail && email.trim() !== '';
  const emailOk = !wantsEmail || (isValidEmail(email) && password.length >= MIN_PASSWORD_LENGTH);
  const emailHint =
    wantsEmail && !isValidEmail(email) ? 'Enter a valid email, or leave it empty.' : undefined;
  const passwordHint =
    wantsEmail && password.length < MIN_PASSWORD_LENGTH ? `At least ${MIN_PASSWORD_LENGTH} characters.` : undefined;

  const phone = phoneDigits ?? existingPhone?.replace(COUNTRY_CODE, '') ?? '';
  const pinsMatch = pin.length === 6 && pin === confirmPin;
  const canSubmit = phone.length === 10 && pinsMatch && emailOk && !saving;

  // A navigator already handles the hardware back button itself; only the
  // navigator-less `onBack` path (RoleSelectScreen) needs this, or Android
  // back would exit the app instead of returning to the role choice.
  useEffect(() => {
    if (!onBack) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  async function handleSave() {
    setSaving(true);
    setError(null);
    let attached: string | null = null;
    if (wantsEmail) {
      // Email first: it's the step most likely to be refused (already in
      // use, weak password), and nothing else has changed yet if it is.
      try {
        await attachEmailToCurrentAccount(email, password);
        attached = normalizeEmail(email);
        setEmailAttached(true);
      } catch (err) {
        setError(friendlyAuthError(err, 'Could not add that email. Try again, or leave it empty.'));
        setSaving(false);
        return;
      }
    }
    try {
      await setRecoveryCredential({
        phone: `${COUNTRY_CODE}${phone}`,
        pin,
        ...(becomeOwner ? { becomeOwner: true } : {}),
      });
      // Mirrored onto the user doc for display (More → Email). After the
      // callable, which creates the doc for a brand-new owner.
      if (attached && uid) await setDoc(userDocRef(asUserId(uid)), { email: attached }, { merge: true }).catch(() => {});
      // From RoleSelectScreen, the new user doc itself moves RootNavigator
      // on — there's nothing to go back to, so only a navigator pops here.
      navigation?.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that. Try again.');
    } finally {
      setSaving(false);
    }
  }

  const screenTitle = isChange ? 'Update your recovery PIN' : 'Secure your account';

  return (
    <Screen topInset={!navigation}>
      {onBack ? <NavBar title={screenTitle} onBack={onBack} disabled={saving} /> : null}
      <KeyboardAwareScrollView bleedTop={false} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {onBack ? null : (
          <ThemedText variant="title" style={{ marginBottom: theme.spacing.md }}>
            {screenTitle}
          </ThemedText>
        )}
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.lg }}>
          {isChange
            ? "You'll need to enter a new PIN below (and the phone number, even if it isn't changing) — nothing is pre-filled for security."
            : becomeOwner
              ? "Owner accounts need a phone number and PIN — it's the only way back in if you ever lose this device. Nothing is verified or sent anywhere; they're just yours to remember. Your account becomes an owner account once you save."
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

        {offerEmail ? (
          <>
            <ThemedText variant="label" style={{ marginTop: theme.spacing.md }}>
              Email (optional)
            </ThemedText>
            <ThemedText variant="muted" style={{ marginBottom: theme.spacing.sm }}>
              Add an email and password as a second way back in — and "Forgot password?" if you lose the PIN.
            </ThemedText>
            <TextField
              label="Email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              placeholder="you@example.com"
              {...(emailHint ? { error: emailHint } : {})}
            />
            {wantsEmail ? (
              <TextField
                label="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
                {...(passwordHint ? { error: passwordHint } : {})}
              />
            ) : null}
          </>
        ) : null}

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? 'Saving…' : 'Save'} onPress={handleSave} disabled={!canSubmit} />
        {/* Outside a navigator the NavBar's arrow is the way back; inside
            one, the stack header has its own, plus this Cancel. */}
        {!onBack && navigation ? (
          <View style={{ marginTop: theme.spacing.sm }}>
            <ThemedButton title="Cancel" onPress={navigation.goBack} variant="secondary" disabled={saving} />
          </View>
        ) : null}
      </KeyboardAwareScrollView>
    </Screen>
  );
}
