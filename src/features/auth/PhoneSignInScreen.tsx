import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { signInWithPhoneNumber, type ConfirmationResult } from '@react-native-firebase/auth';
import { authInstance } from '@lib/auth';
import { formatIndianPhone, friendlyAuthError } from '@lib/authErrors';
import { usePendingInviteStore } from '@lib/pendingInvite';
import { useTheme } from '@ui/ThemeProvider';
import { Card } from '@ui/components/Card';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';

const COUNTRY_CODE = '+91';
const RESEND_COOLDOWN_S = 30;

/** A code request in flight or answered. `confirmation` is a live,
 *  non-serializable ConfirmationResult, so it lives in component state. */
type Sent = { phoneNumber: string; confirmation: ConfirmationResult };

/**
 * The only sign-in screen: mobile number and OTP together, from the start.
 * The code field and Verify are always visible (disabled until a code is
 * sent); after "Send code" the number stays visible but locked, with
 * "Change number" to edit it, so the person can always see which number
 * the code went to.
 */
export function PhoneSignInScreen() {
  const theme = useTheme();
  const t = useT();
  const hasInvite = usePendingInviteStore(s => s.invite !== null);
  const otpRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [digits, setDigits] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'sending' | 'verifying' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn(s => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const phoneNumber = `${COUNTRY_CODE}${digits}`;

  async function sendCode(isResend: boolean) {
    setBusy('sending');
    setError(null);
    setNotice(null);
    try {
      const confirmation = await signInWithPhoneNumber(authInstance(), phoneNumber);
      setSent({ phoneNumber, confirmation });
      setCode('');
      setResendIn(RESEND_COOLDOWN_S);
      if (isResend) setNotice(t('phoneSignIn.newCode'));
      // The code field is always on screen (just disabled until now), so
      // move focus there explicitly rather than relying on autoFocus.
      setTimeout(() => otpRef.current?.focus(), 0);
    } catch (err) {
      setError(friendlyAuthError(err, isResend ? t('phoneSignIn.resendError') : t('phoneSignIn.sendError'), t));
    } finally {
      setBusy(null);
    }
  }

  async function verify() {
    if (!sent) return;
    setBusy('verifying');
    setError(null);
    setNotice(null);
    try {
      // No navigation here: a successful confirm() updates Auth's current
      // user and RootNavigator swaps to the signed-in app on its own.
      await sent.confirmation.confirm(code);
    } catch (err) {
      setError(friendlyAuthError(err, t('phoneSignIn.codeError'), t));
    } finally {
      setBusy(null);
    }
  }

  function changeNumber() {
    setSent(null);
    setCode('');
    setError(null);
    setNotice(null);
    setResendIn(0);
  }

  const phoneLocked = sent !== null;

  return (
    <Screen>
      <View style={styles.centerVertically}>
        {hasInvite && !sent ? (
          <Card>
            <ThemedText variant="subtitle">{t('phoneSignIn.inviteTitle')}</ThemedText>
            <ThemedText variant="muted">
              {t('phoneSignIn.inviteBody')}
            </ThemedText>
          </Card>
        ) : null}

        <View style={[styles.labelRow, { marginBottom: theme.spacing.sm }]}>
          <ThemedText variant="label">{t('recover.phone')}</ThemedText>
          {phoneLocked ? (
            <Pressable onPress={changeNumber} hitSlop={8} disabled={busy !== null}>
              <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                {t('phoneSignIn.changeNumber')}
              </ThemedText>
            </Pressable>
          ) : null}
        </View>
        <View style={[styles.inputRow, { borderColor: theme.colors.border, marginBottom: theme.spacing.lg }]}>
          <ThemedText variant="body" style={{ marginRight: theme.spacing.sm }}>
            {COUNTRY_CODE}
          </ThemedText>
          <TextInput
            style={[styles.input, { color: phoneLocked ? theme.colors.textMuted : theme.colors.text }]}
            value={digits}
            onChangeText={text => setDigits(text.replace(/\D/g, '').slice(0, 10))}
            editable={!phoneLocked}
            keyboardType="number-pad"
            maxLength={10}
            placeholder="98765 43210"
            placeholderTextColor={theme.colors.textMuted}
            autoFocus
          />
        </View>

        {!sent ? (
          <View style={{ marginBottom: theme.spacing.lg }}>
            <ThemedButton
              title={busy === 'sending' ? t('phoneSignIn.sending') : t('phoneSignIn.sendCode')}
              onPress={() => sendCode(false)}
              disabled={digits.length !== 10 || busy !== null}
            />
          </View>
        ) : null}

        {/* The code field and Verify are always on screen — one sign-in
            screen, not a phone screen followed by a code screen. Both stay
            disabled until a code has been sent. */}
        <ThemedText
          variant={sent ? 'body' : 'label'}
          style={{ marginBottom: theme.spacing.sm, color: sent ? theme.colors.text : theme.colors.textMuted }}
        >
          {sent ? t('phoneSignIn.enterCode', { phone: formatIndianPhone(sent.phoneNumber) }) : t('phoneSignIn.otp')}
        </ThemedText>
        <TextInput
          ref={otpRef}
          style={[
            styles.otpInput,
            {
              color: theme.colors.text,
              borderColor: theme.colors.border,
              marginBottom: theme.spacing.lg,
            },
            !sent && styles.disabled,
          ]}
          value={code}
          onChangeText={text => setCode(text.replace(/\D/g, '').slice(0, 6))}
          editable={sent !== null}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          maxLength={6}
          placeholder="123456"
          placeholderTextColor={theme.colors.textMuted}
        />

        {error ? (
          <ThemedText variant="error" style={{ marginBottom: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}
        {notice ? (
          <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
            {notice}
          </ThemedText>
        ) : null}

        <ThemedButton
          title={busy === 'verifying' ? t('phoneSignIn.verifying') : t('phoneSignIn.verify')}
          onPress={verify}
          disabled={!sent || code.length !== 6 || busy !== null}
        />
        {sent ? (
          <Pressable
            onPress={() => sendCode(true)}
            disabled={resendIn > 0 || busy !== null}
            hitSlop={8}
            style={[styles.resend, { marginTop: theme.spacing.lg }]}
          >
            <ThemedText
              variant="label"
              style={{ color: resendIn > 0 || busy !== null ? theme.colors.textMuted : theme.colors.primary }}
            >
              {resendIn > 0 ? t('phoneSignIn.resendIn', { s: resendIn }) : t('phoneSignIn.resend')}
            </ThemedText>
          </Pressable>
        ) : null}
        {busy ? <ActivityIndicator style={{ marginTop: theme.spacing.lg }} /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  centerVertically: { flex: 1, justifyContent: 'center' },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1 },
  // letterSpacing: 0 explicitly: Fabric recycles the native TextInput view,
  // and without it the OTP field's letterSpacing: 8 can leak onto this one.
  input: { flex: 1, fontSize: 18, paddingVertical: 8, letterSpacing: 0 },
  otpInput: { fontSize: 24, letterSpacing: 8, textAlign: 'center', borderBottomWidth: 1, paddingVertical: 8 },
  resend: { alignSelf: 'center' },
  disabled: { opacity: 0.5 },
});
