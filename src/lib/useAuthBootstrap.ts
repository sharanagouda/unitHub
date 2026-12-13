import { useEffect, useMemo, useState } from 'react';
import { setDoc } from '@react-native-firebase/firestore';
import type { User } from '@react-native-firebase/auth';
import { asUserId } from '@domain/ids';
import { userDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { authInstance } from './auth';
import { claimTenantInvite } from './functions';
import { FREE_PLAN_MODE } from './plan';
import { usePendingInviteStore } from './pendingInvite';

export type BootstrapStatus =
  | { phase: 'idle' | 'running' }
  | { phase: 'needsRole' }
  | { phase: 'needsRecovery' }
  | { phase: 'needsEmail' }
  | { phase: 'ready' }
  | { phase: 'error'; message: string };

/**
 * Runs once per sign-in, before any role-based routing:
 *
 *  - a captured invite link (usePendingInviteStore) always wins — it calls
 *    claimTenantInvite, which grants the tenant role regardless of whether
 *    the caller already has a user doc (docs/tenant-claim.md's "owner is
 *    also a tenant" case falls out of this for free, via arrayUnion). This
 *    only fires for the dormant phone-invite path (see AuthNavigator.tsx) —
 *    not reachable from the current anonymous+role-choice flow, but left
 *    wired for when phone verification is reactivated.
 *  - otherwise, a brand-new anonymous sign-in has no role yet: `needsRole`,
 *    until RoleSelectScreen calls `chooseRole()` below. There's no more
 *    "self-serve into owner" default — that was only safe because phone
 *    verification meant a bare sign-in could only ever be a real person
 *    (docs/DECISIONS.md #9); an anonymous sign-in no longer guarantees that.
 *  - an existing user with a doc already and no pending invite needs no
 *    write at all; `userDocRef`'s own live listener is what actually
 *    decides `needsRole`/`needsRecovery`/`ready`, so a role chosen
 *    elsewhere (or an invite claimed by another device) is picked up
 *    without a reload.
 *  - any owner (role chosen just now, or granted later via `becomeOwner`)
 *    with no recovery credential yet stops at `needsRecovery` —
 *    SetRecoveryScreen, mandatory — before `ready`; see
 *    functions/src/setRecoveryCredential.ts.
 */
export function useAuthBootstrap(user: User | null): BootstrapStatus {
  const invite = usePendingInviteStore(s => s.invite);
  const setInvite = usePendingInviteStore(s => s.setInvite);
  const setJustClaimed = usePendingInviteStore(s => s.setJustClaimed);
  const [claimError, setClaimError] = useState<string | null>(null);

  const uid = user ? asUserId(user.uid) : null;
  const userRef = useMemo(() => (uid ? userDocRef(uid) : null), [uid]);
  const { data: userDoc, loading: userDocLoading } = useDoc(userRef);

  useEffect(() => {
    if (!user) {
      setJustClaimed(false);
      setClaimError(null);
      return;
    }
    if (!invite) return;

    let cancelled = false;
    (async () => {
      try {
        // Spread conditionally rather than `inviteToken: invite.inviteToken`
        // — under exactOptionalPropertyTypes, assigning a possibly-undefined
        // value still types as "key present with value undefined", not
        // "key absent", which ClaimTenantInviteRequest's optional field
        // rejects.
        await claimTenantInvite({
          tenancyId: invite.tenancyId,
          ...(invite.inviteToken !== undefined ? { inviteToken: invite.inviteToken } : {}),
        });
        if (!cancelled) {
          setJustClaimed(true);
          setInvite(null);
        }
      } catch (err) {
        if (!cancelled) setClaimError(err instanceof Error ? err.message : 'Something went wrong.');
      }
    })();

    return () => {
      cancelled = true;
    };
    // Depend on user?.uid, not `user` itself — onAuthStateChanged isn't
    // guaranteed to hand back the same object reference for an unchanged
    // signed-in user, and that would re-run this on every emission.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, invite]);

  if (!user) return { phase: 'idle' };
  if (claimError) return { phase: 'error', message: claimError };
  if (invite) return { phase: 'running' }; // claim in flight, or about to start
  if (userDocLoading) return { phase: 'running' };
  if (!userDoc) return { phase: 'needsRole' };
  // Every owner must have a recovery credential — evaluated live off the
  // same listener, so this also fires immediately if a tenant-only account
  // later calls becomeOwner() mid-session, interrupting whatever screen
  // they're on. That's intended: no owner, new or upgraded, skips this.
  // Free-plan mode can't save a PIN (it's a callable) — see lib/plan.ts.
  if (!FREE_PLAN_MODE && userDoc.roles.includes('owner') && !userDoc.recoveryPhone) return { phase: 'needsRecovery' };
  // Its equivalent there: an owner still on a bare anonymous login has
  // nothing to sign back in with after a reinstall, so they must attach an
  // email first (EmailAccountScreen, `secure` mode). Read off the live
  // currentUser, not the `user` prop: linking an email doesn't fire
  // onAuthStateChanged, but it does update currentUser, and the email
  // written to the user doc right after re-renders this.
  const anonymous = authInstance().currentUser?.isAnonymous ?? user.isAnonymous;
  if (FREE_PLAN_MODE && userDoc.roles.includes('owner') && anonymous) return { phase: 'needsEmail' };
  return { phase: 'ready' };
}

/** Called once by RoleSelectScreen — the only write a brand-new anonymous
 *  sign-in needs before anything else works. No `phone` field: there's
 *  nothing verified to record anymore. */
export async function chooseRole(uid: string, role: 'owner' | 'tenant', extra: { email?: string } = {}): Promise<void> {
  const id = asUserId(uid);
  await setDoc(userDocRef(id), { id, roles: [role], ...extra });
}
