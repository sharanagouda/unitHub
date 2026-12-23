import { useMemo, useState } from 'react';
import type { User } from '@react-native-firebase/auth';
import { useMMKVString } from 'react-native-mmkv';
import { asUserId } from '@domain/ids';
import { userDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { ACTIVE_VIEW_KEY } from '@lib/activeView';
import { usePendingInviteStore } from '@lib/pendingInvite';
import { BackExitHandler } from './BackExitHandler';
import { CenteredMessage } from './CenteredMessage';
import { OwnerTabs } from './OwnerTabs';
import { TenantTabs } from './TenantTabs';
import { useT } from '@i18n';

type Role = 'owner' | 'tenant';

/**
 * Role resolution (loading / zero-roles / dual-role switch) is unchanged
 * from before the leaf became bottom-tab navigators — only the rendered
 * shape changed, from a role-branched native-stack to a role-branched
 * bottom-tab navigator (each tab its own small native-stack).
 *
 * Each branch carries a `key` so switching roles unmounts and remounts the
 * other tab tree rather than preserving its navigation state — switching
 * into a role should land you on that role's Home tab, not wherever you
 * last left it.
 */
export function AppNavigator({ user }: { user: User }) {
  const uid = user.uid;
  const ref = useMemo(() => userDocRef(asUserId(uid)), [uid]);
  const { data: userDoc, loading } = useDoc(ref);
  // Straight after claiming an invite, land on the tenancy just claimed.
  const justClaimed = usePendingInviteStore(s => s.justClaimed);
  // The view (owner/tenant) last used on this device, so a relaunch opens
  // where you left off — and, in the tenant view, on its default tab.
  // Straight after claiming an invite, the tenant view wins.
  const t = useT();
  const [storedView, setStoredView] = useMMKVString(ACTIVE_VIEW_KEY);
  const [claimedView, setClaimedView] = useState<Role | null>(justClaimed ? 'tenant' : null);
  const activeRole: Role | null = claimedView ?? (storedView === 'owner' || storedView === 'tenant' ? storedView : null);
  const setActiveRole = (r: Role) => {
    setClaimedView(null);
    setStoredView(r);
  };

  if (loading && !userDoc) {
    return <CenteredMessage text={t('app.loadingAccount')} />;
  }

  const roles = userDoc?.roles ?? [];
  if (roles.length === 0) {
    // Reachable only if the bootstrap write (useAuthBootstrap) hasn't
    // landed yet, or roles were ever cleared server-side — a self-serve
    // sign-in always gets at least 'owner' (docs/DECISIONS.md).
    return <CenteredMessage text={t('app.noRental')} />;
  }

  const canSwitch = roles.includes('owner') && roles.includes('tenant');
  const role: Role =
    activeRole && roles.includes(activeRole) ? activeRole : roles.includes('owner') ? 'owner' : 'tenant';

  return (
    <>
      {role === 'owner' ? (
        <OwnerTabs key="owner" uid={uid} canSwitch={canSwitch} onSwitchRole={() => setActiveRole('tenant')} />
      ) : (
        <TenantTabs key="tenant" uid={uid} canSwitch={canSwitch} onSwitchRole={() => setActiveRole('owner')} />
      )}
      <BackExitHandler />
    </>
  );
}
