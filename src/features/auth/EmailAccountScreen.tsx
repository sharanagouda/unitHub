import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet } from 'react-native';
import { friendlyAuthError } from '@lib/authErrors';
import {
  MIN_PASSWORD_LENGTH,
  attachEmailToCurrentAccount,
  isValidEmail,
  normalizeEmail,
  sendPasswordReset,
  signInWithEmail,
} from '@lib/emailAccount';
import { useTheme } from '@ui/ThemeProvider';
import { NavBar } from '@ui/components/NavBar';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT, type StringKey } from '@i18n';

export type EmailAccountMode = 'create' | 'createTenant' | 'secure' | 'signIn';

interface Props {
  /**
   *  - `create`: a brand-new owner (RoleSelectScreen's "I'm an Owner").
   *  - `createTenant`: a brand-new tenant (free-plan "I'm a Tenant").
   *  - `secure`: an existing owner account that has no email yet —
   *    RootNavigator's mandatory `needsEmail` phase. No way back: until an
   *    email is attached, a reinstall would lose this account's data.
   *  - `signIn`: get back into an existing account, e.g. after a reinstall.
   */
  mode: EmailAccountMode;
  /** Back to the screen that opened this one; also the Android back button. */
  onBack?: () => void;
  /** `create`/`secure`: runs after the email is attached, with the
   *  normalized email — writes the owner role and/or the email to the user doc. */
  onAttached?: (email: string) => Promise<void>;
}

export const TENANT_EMAIL_TAKEN: StringKey = 'auth.emailTakenTenant';

const COPY: Record<EmailAccountMode, { title: StringKey; intro: StringKey; submit: StringKey; busy: StringKey }> = {
  create: {
    title: 'auth.createOwnerTitle',
    intro: 'auth.createOwnerIntro',
    submit: 'auth.createAccount',
    busy: 'auth.creating',
  },
  createTenant: {
    title: 'auth.createTenantTitle',
    intro: 'auth.createTenantIntro',
    submit: 'auth.createAccount',
    busy: 'auth.creating',
  },
  secure: {
    title: 'auth.secureTitle',
    intro: 'auth.secureIntro',
    submit: 'common.save',
    busy: 'common.saving',
  },
  signIn: {
    title: 'auth.signIn',
    intro: 'auth.signInIntro',
    submit: 'auth.signIn',
    busy: 'auth.signingIn',
  },
};

/**
 * Email + password for owners in free-plan mode — see lib/emailAccount.ts.
 * No navigation on success in any mode: attaching an email (then writing
 * the role) or signing in changes the auth user / user doc, and
 * RootNavigator's live listeners move on by themselves.
 */
export function EmailAccountScreen({ mode, onBack, onAttached }: Props) {
  const theme = useTheme();
  const t = useT();
  const copy = COPY[mode];
  const isSignIn = mode === 'signIn';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // "Forgot password?" opens its own page over the sign-in form.
  const [resetting, setResetting] = useState(false);

  const emailOk = isValidEmail(email);
  const passwordOk = password.length >= MIN_PASSWORD_LENGTH;
  const confirmOk = isSignIn || password === confirm;
  const canSubmit = emailOk && passwordOk && confirmOk && !busy;

  const back = useCallback(() => {
    if (resetting) setResetting(false);
    else onBack?.();
  }, [onBack, resetting]);
  useEffect(() => {
    if (!onBack && !resetting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => sub.remove();
  }, [onBack, resetting, back]);

  async function handleSubmit() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (isSignIn) {
        await signInWithEmail(email, password);
      } else {
        await attachEmailToCurrentAccount(email, password);
        await onAttached?.(normalizeEmail(email));
      }
    } catch (err) {
      const code = (err as { code?: string } | null)?.code ?? '';
      const emailTaken = /email-already-in-use|credential-already-in-use/.test(code || String(err));
      // An owner signing up again as a tenant: one account holds both roles.
      if (mode === 'createTenant' && emailTaken) setError(t(TENANT_EMAIL_TAKEN));
      else setError(friendlyAuthError(err, isSignIn ? t('auth.signInError') : t('auth.saveError'), t));
      setBusy(false);
    }
    // No `finally` on success — RootNavigator replaces this screen.
  }

  if (resetting) {
    return <ResetPasswordView initialEmail={email} onBack={() => setResetting(false)} />;
  }

  const passwordHint =
    !isSignIn && password.length > 0 && !passwordOk ? t('auth.minChars', { n: MIN_PASSWORD_LENGTH }) : undefined;
  const confirmHint = !isSignIn && confirm.length > 0 && !confirmOk ? t('auth.mismatch') : undefined;

  return (
    <Screen topInset>
      {onBack ? <NavBar title={t(copy.title)} onBack={back} disabled={busy} /> : null}
      <KeyboardAwareScrollView bleedTop={false} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {onBack ? null : (
          <ThemedText variant="title" style={{ marginBottom: theme.spacing.md }}>
            {t(copy.title)}
          </ThemedText>
        )}
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.lg }}>
          {t(copy.intro)}
        </ThemedText>

        <TextField
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          placeholder="you@example.com"
        />
        <TextField
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete={isSignIn ? 'current-password' : 'new-password'}
          {...(passwordHint ? { error: passwordHint } : {})}
        />
        {isSignIn ? null : (
          <TextField
            label={t('auth.confirmPassword')}
            value={confirm}
            onChangeText={setConfirm}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            {...(confirmHint ? { error: confirmHint } : {})}
          />
        )}

        {error ? (
          <ThemedText variant="error" style={{ marginBottom: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}
        {notice ? (
          <ThemedText variant="body" style={{ marginBottom: theme.spacing.md, color: theme.colors.success }}>
            {notice}
          </ThemedText>
        ) : null}

        <ThemedButton title={busy ? t(copy.busy) : t(copy.submit)} onPress={handleSubmit} disabled={!canSubmit} />

        {isSignIn ? (
          <Pressable
            onPress={() => {
              setError(null);
              setNotice(null);
              setResetting(true);
            }}
            hitSlop={8}
            accessibilityRole="button" style={{ ...styles.center, marginTop: theme.spacing.lg }}>
            <ThemedText variant="label" style={{ color: theme.colors.primary }}>
              {t('auth.forgot')}
            </ThemedText>
          </Pressable>
        ) : null}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

/** "Forgot password?" — its own page: email (prefilled from the sign-in
 *  form), one button, and a clear result, instead of a line of text that
 *  appeared above the Sign in button and shifted it. */
function ResetPasswordView({ initialEmail, onBack }: { initialEmail: string; onBack: () => void }) {
  const theme = useTheme();
  const t = useT();
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function handleSend() {
    setBusy(true);
    setError(null);
    try {
      await sendPasswordReset(email);
      setSentTo(normalizeEmail(email));
    } catch (err) {
      setError(friendlyAuthError(err, t('auth.resetError'), t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen topInset>
      <NavBar title={t('auth.resetTitle')} onBack={onBack} disabled={busy} />
      <KeyboardAwareScrollView bleedTop={false} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {sentTo ? (
          <>
            <ThemedText variant="body" style={{ marginBottom: theme.spacing.md }}>
              {t('auth.resetSent', { email: sentTo })}
            </ThemedText>
            <ThemedText variant="muted" style={{ marginBottom: theme.spacing.lg }}>
              {t('auth.resetNext')}
            </ThemedText>
            <ThemedButton title={t('auth.backToSignIn')} onPress={onBack} />
          </>
        ) : (
          <>
            <ThemedText variant="muted" style={{ marginBottom: theme.spacing.lg }}>
              {t('auth.resetIntro')}
            </ThemedText>
            <TextField
              label={t('auth.email')}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              placeholder="you@example.com"
              autoFocus={!initialEmail}
            />
            {error ? (
              <ThemedText variant="error" style={{ marginBottom: theme.spacing.md }}>
                {error}
              </ThemedText>
            ) : null}
            <ThemedButton
              title={busy ? t('auth.sending') : t('auth.sendReset')}
              onPress={handleSend}
              disabled={!isValidEmail(email) || busy}
            />
          </>
        )}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignSelf: 'center' },
});
