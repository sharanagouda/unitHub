import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { signInWithCustomToken } from '@react-native-firebase/auth';
import { chooseRole } from '@lib/useAuthBootstrap';
import { authInstance } from '@lib/auth';
import { devSignInAsSeed } from '@lib/functions';
import { useTheme } from '@ui/ThemeProvider';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { RecoverAccountScreen } from './RecoverAccountScreen';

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
 * account with no `users/{uid}` doc yet. No navigation on success —
 * `useAuthBootstrap`'s live listener on that doc picks up the write and
 * RootNavigator swaps content on its own, same precedent as
 * PhoneSignInScreen.verify() used to rely on for native phone auth.
 */
export function RoleSelectScreen() {
  const theme = useTheme();
  const [recovering, setRecovering] = useState(false);
  const [choosing, setChoosing] = useState<'owner' | 'tenant' | null>(null);
  const [devBusy, setDevBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (recovering) {
    return <RecoverAccountScreen onBack={() => setRecovering(false)} />;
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
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', gap: theme.spacing.md }}>
        <ThemedText variant="title" style={{ textAlign: 'center', marginBottom: theme.spacing.lg }}>
          Welcome to UnitHub
        </ThemedText>
        <ThemedText variant="body" style={{ textAlign: 'center', marginBottom: theme.spacing.lg }}>
          Are you renting out a property, or renting one?
        </ThemedText>

        <ThemedButton
          title={choosing === 'owner' ? 'Setting up…' : "I'm an Owner"}
          onPress={() => pick('owner')}
          disabled={choosing !== null}
        />
        <ThemedButton
          title={choosing === 'tenant' ? 'Setting up…' : "I'm a Tenant"}
          onPress={() => pick('tenant')}
          disabled={choosing !== null}
          variant="secondary"
        />

        <Pressable onPress={() => setRecovering(true)} hitSlop={8} style={{ alignSelf: 'center' }}>
          <ThemedText variant="label" style={{ color: theme.colors.primary }}>
            Already have an owner account? Recover it
          </ThemedText>
        </Pressable>

        {error ? (
          <ThemedText variant="error" style={{ textAlign: 'center', marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        {__DEV__ ? (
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
