/**
 * Free-plan (Spark) mode — lib/plan.ts. Every other test runs in full mode
 * (`__DEV__` is true under Jest); this file forces FREE_PLAN_MODE on and
 * checks that nothing which needs a callable or Storage is reachable.
 */
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import type { User } from '@react-native-firebase/auth';
import { getAuth, linkWithCredential } from '@react-native-firebase/auth';
import { TextField } from '@ui/components/TextField';
import { setDoc } from '@react-native-firebase/firestore';
import { httpsCallable } from '@react-native-firebase/functions';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ThemedButton } from '@ui/components/ThemedButton';
import { NavBar } from '@ui/components/NavBar';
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

const fakeAuth = { currentUser: { uid: 'user1' } as { uid: string; isAnonymous?: boolean } | null };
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
    it('"I\'m an Owner" opens the email form — nothing is written until the email is attached', async () => {
      const r = render(<RoleSelectScreen />);
      const owner = r.root.findAllByType(ThemedButton).find(b => b.props.title === "I'm an Owner")!;
      await act(async () => {
        owner.props.onPress();
      });
      expect(texts(r)).toContain('Create your owner account');
      expect(setDoc).not.toHaveBeenCalled();
      expect(httpsCallable).not.toHaveBeenCalled();
    });

    it('the back arrow on the email form returns to the role choice with nothing saved', async () => {
      const r = render(<RoleSelectScreen />);
      await act(async () => {
        r.root.findAllByType(ThemedButton).find(b => b.props.title === "I'm an Owner")!.props.onPress();
      });
      act(() => {
        r.root.findByType(NavBar).props.onBack();
      });
      expect(texts(r)).toContain('Welcome to UnitHub');
      expect(setDoc).not.toHaveBeenCalled();
    });

    it('creating the account links the email, then writes the owner role with that email', async () => {
      const r = render(<RoleSelectScreen />);
      await act(async () => {
        r.root.findAllByType(ThemedButton).find(b => b.props.title === "I'm an Owner")!.props.onPress();
      });
      const field = (label: string) => r.root.findAllByType(TextField).find(f => f.props.label === label)!;
      act(() => field('Email').props.onChangeText(' Owner@Example.com '));
      act(() => field('Password').props.onChangeText('secret1'));
      act(() => field('Confirm password').props.onChangeText('secret1'));
      await act(async () => {
        await r.root.findAllByType(ThemedButton).find(b => b.props.title === 'Create account')!.props.onPress();
      });
      expect(linkWithCredential).toHaveBeenCalled();
      expect(setDoc).toHaveBeenCalledWith(expect.anything(), { id: 'user1', roles: ['owner'], email: 'owner@example.com' });
    });

    it('"I\'m a Tenant" creates an email account, then writes the tenant role — no callable', async () => {
      const r = render(<RoleSelectScreen />);
      await act(async () => {
        r.root.findAllByType(ThemedButton).find(b => b.props.title === "I'm a Tenant")!.props.onPress();
      });
      expect(texts(r)).toContain('Create your tenant account');
      const field = (label: string) => r.root.findAllByType(TextField).find(f => f.props.label === label)!;
      act(() => field('Email').props.onChangeText('tenant@example.com'));
      act(() => field('Password').props.onChangeText('secret1'));
      act(() => field('Confirm password').props.onChangeText('secret1'));
      await act(async () => {
        await r.root.findAllByType(ThemedButton).find(b => b.props.title === 'Create account')!.props.onPress();
      });
      expect(setDoc).toHaveBeenCalledWith(expect.anything(), { id: 'user1', roles: ['tenant'], email: 'tenant@example.com' });
      expect(httpsCallable).not.toHaveBeenCalled();
    });

    it('tenant sign-up with an owner\'s email points them to sign in and add the rental there', async () => {
      jest.mocked(linkWithCredential).mockRejectedValueOnce(Object.assign(new Error('[auth/credential-already-in-use] x'), { code: 'auth/credential-already-in-use' }));
      const r = render(<RoleSelectScreen />);
      await act(async () => {
        r.root.findAllByType(ThemedButton).find(b => b.props.title === "I'm a Tenant")!.props.onPress();
      });
      const field = (label: string) => r.root.findAllByType(TextField).find(f => f.props.label === label)!;
      act(() => field('Email').props.onChangeText('owner@example.com'));
      act(() => field('Password').props.onChangeText('secret1'));
      act(() => field('Confirm password').props.onChangeText('secret1'));
      await act(async () => {
        await r.root.findAllByType(ThemedButton).find(b => b.props.title === 'Create account')!.props.onPress();
      });
      expect(texts(r).some(t => t.includes("I'm also a tenant somewhere"))).toBe(true);
      expect(setDoc).not.toHaveBeenCalled();
    });

    it('offers "Sign in" for an existing account and the tenant role, but not PIN recovery', () => {
      const r = render(<RoleSelectScreen />);
      expect(buttonTitles(r)).toContain("I'm a Tenant");
      expect(texts(r)).not.toContain('Recover with phone number and PIN');
      expect(texts(r)).toContain('Already have an account? Sign in');
    });
  });

  describe('useAuthBootstrap', () => {
    function Harness({ user }: { user: User }) {
      return <ThemedText>{JSON.stringify(useAuthBootstrap(user))}</ThemedText>;
    }

    it('asks an owner still on an anonymous login to add an email (needsEmail)', () => {
      fakeAuth.currentUser = { uid: 'user1', isAnonymous: true };
      installFakeFirestore({ users: [fakeUser({ id: 'user1', roles: ['owner'] })] });
      const r = render(<Harness user={{ uid: 'user1', isAnonymous: true } as User} />);
      expect(JSON.parse(r.root.findByType(ThemedText).props.children as string)).toEqual({ phase: 'needsEmail' });
    });

    it('lets an email-linked owner straight in — no PIN needed (ready, not needsRecovery)', () => {
      fakeAuth.currentUser = { uid: 'user1', isAnonymous: false };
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
              {() => <MoreScreen currentView="owner" canSwitchRole={false} onSwitchRole={jest.fn()} />}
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
