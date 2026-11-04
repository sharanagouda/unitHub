import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { User } from '@react-native-firebase/auth';
import { httpsCallable } from '@react-native-firebase/functions';
import { ThemedText } from '@ui/components/ThemedText';
import { useAuthBootstrap, type BootstrapStatus } from '@lib/useAuthBootstrap';
import { usePendingInviteStore } from '@lib/pendingInvite';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeUser } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';

function Harness({ user }: { user: User | null }) {
  const status = useAuthBootstrap(user);
  return <ThemedText>{JSON.stringify(status)}</ThemedText>;
}

let mounted: ReactTestRenderer | undefined;

function renderHarness(user: User | null): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <Harness user={user} />
      </TestProviders>,
    );
  });
  mounted = renderer;
  return renderer;
}

function statusOf(renderer: ReactTestRenderer): BootstrapStatus {
  return JSON.parse(renderer.root.findByType(ThemedText).props.children as string);
}

const signedInUser = { uid: 'user1' } as User;

describe('useAuthBootstrap', () => {
  beforeEach(() => {
    usePendingInviteStore.setState({ invite: null, justClaimed: false });
  });

  // Each test mounts its own Harness subscribed to the shared zustand
  // store — unmount it before the next test's setState calls fire, or a
  // stale, still-subscribed Harness from a prior test warns about an
  // update outside act().
  afterEach(() => {
    act(() => {
      mounted?.unmount();
    });
    mounted = undefined;
  });

  it('is idle when there is no signed-in user', () => {
    installFakeFirestore({ users: [] });
    const renderer = renderHarness(null);
    expect(statusOf(renderer)).toEqual({ phase: 'idle' });
  });

  it('settles on needsRole for a brand-new user with no doc and no pending invite', () => {
    installFakeFirestore({ users: [] });
    const renderer = renderHarness(signedInUser);
    expect(statusOf(renderer)).toEqual({ phase: 'needsRole' });
  });

  it('settles on ready for a tenant-only user — no recovery credential ever needed', () => {
    installFakeFirestore({ users: [fakeUser({ id: 'user1', roles: ['tenant'] })] });
    const renderer = renderHarness(signedInUser);
    expect(statusOf(renderer)).toEqual({ phase: 'ready' });
  });

  describe('owner recovery credential', () => {
    it('settles on needsRecovery for an owner with no recoveryPhone set yet', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'user1', roles: ['owner'] })] });
      const renderer = renderHarness(signedInUser);
      expect(statusOf(renderer)).toEqual({ phase: 'needsRecovery' });
    });

    it('settles on ready for an owner who already has a recoveryPhone', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'user1', roles: ['owner'], recoveryPhone: '+919876543210' })] });
      const renderer = renderHarness(signedInUser);
      expect(statusOf(renderer)).toEqual({ phase: 'ready' });
    });

    it('settles on needsRecovery for a dual-role (owner+tenant) user with no recoveryPhone', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'user1', roles: ['owner', 'tenant'] })] });
      const renderer = renderHarness(signedInUser);
      expect(statusOf(renderer)).toEqual({ phase: 'needsRecovery' });
    });
  });

  it('prioritizes a pending invite over needsRole, even with no user doc yet', async () => {
    const mockCallable = jest.fn(() => Promise.resolve({ data: { tenancyId: 't1', unitId: 'unit1' } }));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    usePendingInviteStore.setState({ invite: { tenancyId: 't1' }, justClaimed: false });
    installFakeFirestore({ users: [] });

    const renderer = renderHarness(signedInUser);
    expect(statusOf(renderer)).toEqual({ phase: 'running' });

    // Let the in-flight claim settle within an act() boundary, so its
    // resulting setJustClaimed/setInvite state updates don't warn after
    // this test has already returned.
    await act(async () => {
      await Promise.resolve();
    });
  });
});
