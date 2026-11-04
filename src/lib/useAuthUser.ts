import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInAnonymously, signOut, type User } from '@react-native-firebase/auth';
import { createMMKV } from 'react-native-mmkv';
import { authInstance } from './auth';

export interface AuthUserState {
  user: User | null;
  /** True until the first onAuthStateChanged callback fires. */
  initializing: boolean;
  /** Set only if the automatic anonymous sign-in itself fails (e.g.
   *  offline) — there's no sign-in screen to fall back to, so this is the
   *  one case RootNavigator has to show something instead of a user. */
  signInError: string | null;
}

const INSTALLED_KEY = 'app.installed';

/**
 * iOS keeps Firebase Auth's session in the Keychain, which survives an app
 * uninstall — so a reinstall (or a phone passed on after deleting the app)
 * would otherwise open straight into the previous user's account and rent
 * data. MMKV lives in the app container and *is* wiped on uninstall, so a
 * missing marker means "fresh install": sign out once before listening.
 */
async function signOutIfFreshInstall(): Promise<void> {
  const storage = createMMKV();
  if (storage.getBoolean(INSTALLED_KEY)) return;
  if (authInstance().currentUser) await signOut(authInstance()).catch(() => {});
  storage.set(INSTALLED_KEY, true);
}

/**
 * Phone verification is dormant for now (see docs/DECISIONS.md) — every
 * sign-in is anonymous, picked automatically the moment there's no current
 * user, so there's no sign-in screen for a person to see at all. A role
 * choice and any tenant linking happen afterward (useAuthBootstrap,
 * RoleSelectScreen).
 */
export function useAuthUser(): AuthUserState {
  const [state, setState] = useState<AuthUserState>({ user: null, initializing: true, signInError: null });

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    signOutIfFreshInstall().finally(() => {
      if (cancelled) return;
      unsubscribe = onAuthStateChanged(authInstance(), user => {
        setState({ user, initializing: false, signInError: null });
        if (!user) {
          signInAnonymously(authInstance()).catch(err => {
            if (cancelled) return;
            setState(s => ({
              ...s,
              signInError: err instanceof Error ? err.message : 'Could not sign in. Check your connection and try again.',
            }));
          });
        }
      });
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  return state;
}
