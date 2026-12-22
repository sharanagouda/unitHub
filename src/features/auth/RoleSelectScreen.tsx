import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { signInWithCustomToken } from '@react-native-firebase/auth';
import { chooseRole } from '@lib/useAuthBootstrap';
import { authInstance } from '@lib/auth';
import { devSignInAsSeed } from '@lib/functions';
import { FREE_PLAN_MODE } from '@lib/plan';
import { useTheme } from '@ui/ThemeProvider';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { EmailAccountScreen } from './EmailAccountScreen';
import { RecoverAccountScreen } from './RecoverAccountScreen';
import { SetRecoveryScreen } from './SetRecoveryScreen';

// scripts/seed-emulator.mjs's fixed uids — only reachable via
// devSignInAsSeed, which refuses to run outside the Functions emulator
// regardless of this __DEV__ check, so this block is harmless even if it
// somehow rendered in a release build.
const SEED_ACCOUNTS: readonly { uid: string; label: string }[] = [
  { uid: 'owner-demo', label: 'owner-demo' },
  { uid: 'tenant-demo', label: 'tenant-demo' },
  { uid: 'dual-demo', label: 'dual-demo' },
];

/**
 * Shown once, right after the automatic anonymous sign-in, to a brand-new
 * account with no `users/{uid}` doc yet. "I'm a Tenant" writes the role
 * directly; "I'm an Owner" writes nothing yet — it opens SetRecoveryScreen
 * in `becomeOwner` mode, which grants the role in the same server write as
 * the mandatory recovery PIN, so "Back" from there returns here with the
 * account still role-less. No navigation on success either way —
 * `useAuthBootstrap`'s live listener on that doc picks up the write and
 * RootNavigator swaps content on its own, same precedent as
 * PhoneSignInScreen.verify() used to rely on for native phone auth.
 */
export function RoleSelectScreen() {
  const theme = useTheme();
  const [recovering, setRecovering] = useState(false);
  const [settingUpOwner, setSettingUpOwner] = useState(false);
  // Dev-only seeded sign-in stays out of sight even in debug builds; a
  // long-press on the title reveals it (e2e/devSignIn.yaml does this).
  const [showDevTools, setShowDevTools] = useState(false);
  const backToRoleChoice = useCallback(() => setSettingUpOwner(false), []);
  // Free-plan mode: owners use email + password instead of phone + PIN.
  const [emailMode, setEmailMode] = useState<'create' | 'createTenant' | 'signIn' | null>(null);
  const closeEmail = useCallback(() => setEmailMode(null), []);
  const [choosing, setChoosing] = useState<'owner' | 'tenant' | null>(null);
  const [devBusy, setDevBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (recovering) {
    return <RecoverAccountScreen onBack={() => setRecovering(false)} />;
  }
  if (settingUpOwner) {
    return <SetRecoveryScreen becomeOwner onBack={backToRoleChoice} />;
  }
  if (emailMode) {
    return (
      <EmailAccountScreen
        mode={emailMode}
        onBack={closeEmail}
        onAttached={async email => {
          const uid = authInstance().currentUser?.uid;
          if (uid) await chooseRole(uid, emailMode === 'createTenant' ? 'tenant' : 'owner', { email });
        }}
      />
    );
  }

  async function pick(role: 'owner' | 'tenant') {
    const uid = authInstance().currentUser?.uid;
    if (!uid) return;
    setChoosing(role);
    setError(null);
    try {
      await chooseRole(uid, role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that. Try again.');
      setChoosing(null);
    }
  }

  async function devSignIn(uid: string) {
    setDevBusy(uid);
    setError(null);
    try {
      const { data } = await devSignInAsSeed({ uid });
      await signInWithCustomToken(authInstance(), data.customToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in as that account.');
      setDevBusy(null);
    }
  }

  return (
    <Screen topInset>
      <View style={{ flex: 1, justifyContent: 'center', gap: theme.spacing.md }}>
        <Pressable
          onLongPress={__DEV__ ? () => setShowDevTools(v => !v) : undefined}
          delayLongPress={800}
          accessibilityRole="header"
        >
          <ThemedText variant="title" style={{ textAlign: 'center', marginBottom: theme.spacing.lg }}>
            Welcome to UnitHub
          </ThemedText>
        </Pressable>
        <ThemedText variant="body" style={{ textAlign: 'center', marginBottom: theme.spacing.lg }}>
          Are you renting out a property, or renting one?
        </ThemedText>

        <ThemedButton
          title={choosing === 'owner' ? 'Setting up…' : "I'm an Owner"}
          onPress={() => {
            // Free-plan mode has no callable to save a PIN with — the
            // owner signs up with email + password instead (lib/plan.ts).
            if (FREE_PLAN_MODE) {
              setError(null);
              setEmailMode('create');
              return;
            }
            setError(null);
            setSettingUpOwner(true);
          }}
          disabled={choosing !== null}
        />
        {/* Free-plan mode: tenants sign up by email too, then link with
            the owner's code (DECISIONS #24); PIN recovery is a callable,
            so everyone signs back in by email. */}
        {FREE_PLAN_MODE ? (
          <>
            <ThemedButton
              title="I'm a Tenant"
              onPress={() => {
                setError(null);
                setEmailMode('createTenant');
              }}
              disabled={choosing !== null}
              variant="secondary"
            />
            <Pressable onPress={() => setEmailMode('signIn')} hitSlop={8} style={{ alignSelf: 'center' }}>
              <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                Already have an account? Sign in
              </ThemedText>
            </Pressable>
          </>
        ) : (
          <>
            <ThemedButton
              title={choosing === 'tenant' ? 'Setting up…' : "I'm a Tenant"}
              onPress={() => pick('tenant')}
              disabled={choosing !== null}
              variant="secondary"
            />

            {/* Two ways back into an existing owner account: the email +
                password it was secured with, or the recovery phone + PIN. */}
            <Pressable onPress={() => setEmailMode('signIn')} hitSlop={8} style={{ alignSelf: 'center' }}>
              <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                Already have an account? Sign in with email
              </ThemedText>
            </Pressable>
            <Pressable onPress={() => setRecovering(true)} hitSlop={8} style={{ alignSelf: 'center' }}>
              <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                Recover with phone number and PIN
              </ThemedText>
            </Pressable>
          </>
        )}

        {error ? (
          <ThemedText variant="error" style={{ textAlign: 'center', marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        {__DEV__ && showDevTools ? (
          <View style={{ marginTop: theme.spacing.xl, gap: theme.spacing.sm }}>
            <ThemedText variant="label" style={{ textAlign: 'center' }}>
              Dev: sign in as a seeded account
            </ThemedText>
            {SEED_ACCOUNTS.map(a => (
              <ThemedButton
                key={a.uid}
                title={devBusy === a.uid ? 'Signing in…' : a.label}
                onPress={() => devSignIn(a.uid)}
                variant="secondary"
                disabled={choosing !== null || devBusy !== null}
              />
            ))}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
