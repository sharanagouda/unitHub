import { create } from 'zustand';

export interface PendingInvite {
  tenancyId: string;
  inviteToken?: string;
}

interface PendingInviteState {
  invite: PendingInvite | null;
  setInvite: (invite: PendingInvite | null) => void;
  /** Set by useAuthBootstrap once an invite is claimed, so AppNavigator
   *  opens the tenant view first — even for someone who already had the
   *  owner role (e.g. signed in once before ever tapping the link). */
  justClaimed: boolean;
  setJustClaimed: (justClaimed: boolean) => void;
}

/**
 * Holds an invite captured from a deep link (see useDeepLinkInvite.ts) until
 * sign-in completes — the tenancy doc itself is unreadable pre-claim
 * (firestore.rules), so there's nothing to look up until then. Consumed and
 * cleared by useAuthBootstrap.ts.
 */
export const usePendingInviteStore = create<PendingInviteState>(set => ({
  invite: null,
  setInvite: invite => set({ invite }),
  justClaimed: false,
  setJustClaimed: justClaimed => set({ justClaimed }),
}));
