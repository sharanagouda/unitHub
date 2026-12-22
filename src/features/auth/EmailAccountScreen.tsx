import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable } from 'react-native';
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

const COPY: Record<EmailAccountMode, { title: string; intro: string; submit: string; busy: string }> = {
  create: {
    title: 'Create your owner account',
    intro:
      "Use an email and password you'll remember — they're how you get your properties and rent records back if you reinstall the app or change phones.",
    submit: 'Create account',
    busy: 'Creating…',
  },
  createTenant: {
    title: 'Create your tenant account',
    intro:
      "Use an email and password you'll remember — they're how you get your rent receipts back if you reinstall the app or change phones. Next, you'll enter the code your owner shared.",
    submit: 'Create account',
    busy: 'Creating…',
  },
  secure: {
    title: 'Secure your account',
    intro:
      "Add an email and password to this account. Without one, deleting the app or changing phones would lose all your data — with one, you just sign in again.",
    submit: 'Save',
    busy: 'Saving…',
  },
  signIn: {
    title: 'Sign in',
    intro: 'Sign in with the email and password you used before. Your properties and records come back with it.',
    submit: 'Sign in',
    busy: 'Signing in…',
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
  const copy = COPY[mode];
  const isSignIn = mode === 'signIn';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const emailOk = isValidEmail(email);
  const passwordOk = password.length >= MIN_PASSWORD_LENGTH;
  const confirmOk = isSignIn || password === confirm;
  const canSubmit = emailOk && passwordOk && confirmOk && !busy;

  const back = useCallback(() => onBack?.(), [onBack]);
  useEffect(() => {
    if (!onBack) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => sub.remove();
  }, [onBack, back]);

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
      setError(friendlyAuthError(err, isSignIn ? 'Could not sign in. Try again.' : 'Could not save that. Try again.'));
      setBusy(false);
    }
    // No `finally` on success — RootNavigator replaces this screen.
  }

  async function handleForgot() {
    if (!emailOk) {
      setError('Enter your email above first, then tap "Forgot password?".');
      return;
    }
    setError(null);
    try {
      await sendPasswordReset(email);
      setNotice(`We've sent a password reset link to ${normalizeEmail(email)}. Check your inbox (and spam).`);
    } catch (err) {
      setError(friendlyAuthError(err, 'Could not send the reset email. Try again.'));
    }
  }

  const passwordHint =
    !isSignIn && password.length > 0 && !passwordOk ? `At least ${MIN_PASSWORD_LENGTH} characters.` : undefined;
  const confirmHint = !isSignIn && confirm.length > 0 && !confirmOk ? "Passwords don't match." : undefined;

  return (
    <Screen topInset>
      {onBack ? <NavBar title={copy.title} onBack={back} disabled={busy} /> : null}
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {onBack ? null : (
          <ThemedText variant="title" style={{ marginBottom: theme.spacing.md }}>
            {copy.title}
          </ThemedText>
        )}
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.lg }}>
          {copy.intro}
        </ThemedText>

        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          placeholder="you@example.com"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete={isSignIn ? 'current-password' : 'new-password'}
          {...(passwordHint ? { error: passwordHint } : {})}
        />
        {isSignIn ? null : (
          <TextField
            label="Confirm password"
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

        <ThemedButton title={busy ? copy.busy : copy.submit} onPress={handleSubmit} disabled={!canSubmit} />

        {isSignIn ? (
          <Pressable onPress={handleForgot} hitSlop={8} style={{ alignSelf: 'center', marginTop: theme.spacing.lg }}>
            <ThemedText variant="label" style={{ color: theme.colors.primary }}>
              Forgot password?
            </ThemedText>
          </Pressable>
        ) : null}
      </KeyboardAwareScrollView>
    </Screen>
  );
}
