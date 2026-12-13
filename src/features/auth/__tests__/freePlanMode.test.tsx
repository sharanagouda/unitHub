/**
 * Free-plan (Spark) mode — lib/plan.ts. Every other test runs in full mode
 * (`__DEV__` is true under Jest); this file forces FREE_PLAN_MODE on and
 * checks that nothing which needs a callable or Storage is reachable.
 */
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import type { User } from '@react-native-firebase/auth';
import { getAuth } from '@react-native-firebase/auth';
import { setDoc } from '@react-native-firebase/firestore';
import { httpsCallable } from '@react-native-firebase/functions';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useAuthBootstrap } from '@lib/useAuthBootstrap';
import { Alert } from 'react-native';
import { selfDeleteAccount } from '@lib/selfDeleteAccount';
import { MoreScreen } from '../../more/MoreScreen';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeUser } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { RoleSelectScreen } from '../RoleSelectScreen';

jest.mock('@lib/plan', () => ({ FREE_PLAN_MODE: true }));
jest.mock('@lib/selfDeleteAccount', () => ({ selfDeleteAccount: jest.fn(() => Promise.resolve()) }));

const fakeAuth = { currentUser: { uid: 'user1' } as { uid: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

function render(element: React.ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(<TestProviders>{element}</TestProviders>);
  });
  return renderer;
}

const buttonTitles = (r: ReactTestRenderer) => r.root.findAllByType(ThemedButton).map(b => b.props.title as string);
const texts = (r: ReactTestRenderer) =>
  r.root.findAllByType(ThemedText).map(n => (typeof n.props.children === 'string' ? n.props.children : ''));

describe('free-plan mode', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'user1' };
  });

  describe('RoleSelectScreen', () => {
    it('makes "I\'m an Owner" a direct client write — no PIN form, no callable', async () => {
      const r = render(<RoleSelectScreen />);
      const owner = r.root.findAllByType(ThemedButton).find(b => b.props.title === "I'm an Owner")!;
      await act(async () => {
        owner.props.onPress();
      });
      expect(setDoc).toHaveBeenCalledWith(expect.anything(), { id: 'user1', roles: ['owner'] });
      expect(httpsCallable).not.toHaveBeenCalled();
      expect(texts(r)).not.toContain('Secure your account');
    });

    it('offers neither the tenant role nor account recovery', () => {
      const r = render(<RoleSelectScreen />);
      expect(buttonTitles(r)).not.toContain("I'm a Tenant");
      expect(texts(r)).not.toContain('Already have an owner account? Recover it');
    });
  });

  describe('useAuthBootstrap', () => {
    function Harness({ user }: { user: User }) {
      return <ThemedText>{JSON.stringify(useAuthBootstrap(user))}</ThemedText>;
    }

    it('lets an owner with no recovery PIN straight in (ready, not needsRecovery)', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'user1', roles: ['owner'] })] });
      const r = render(<Harness user={{ uid: 'user1' } as User} />);
      expect(JSON.parse(r.root.findByType(ThemedText).props.children as string)).toEqual({ phase: 'ready' });
    });
  });

  describe('MoreScreen', () => {
    it('keeps "Delete account" (Play requires it) and deletes client-side — no callable', async () => {
      jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      installFakeFirestore({ users: [fakeUser({ id: 'user1', roles: ['owner'] })] });
      const Stack = createNativeStackNavigator();
      const r = render(
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="More">
              {() => <MoreScreen canSwitchRole={false} switchRoleLabel="" onSwitchRole={jest.fn()} />}
            </Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>,
      );
      const link = r.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === 'Delete account'),
      );
      act(() => {
        (link.props as { onPress: () => void }).onPress();
      });
      const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] ?? [];
      await act(async () => {
        await buttons.find(b => b.text === 'Delete')?.onPress?.();
      });
      expect(selfDeleteAccount).toHaveBeenCalled();
      expect(httpsCallable).not.toHaveBeenCalledWith(expect.anything(), 'deleteAccount');
    });
  });
});
