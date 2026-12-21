import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { getAuth, signInWithCustomToken } from '@react-native-firebase/auth';
import { setDoc } from '@react-native-firebase/firestore';
import { httpsCallable } from '@react-native-firebase/functions';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { NavBar } from '@ui/components/NavBar';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../testUtils/providers';
import { RoleSelectScreen } from '../RoleSelectScreen';

const fakeAuth = { currentUser: { uid: 'user1' } as { uid: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

function renderScreen(): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <RoleSelectScreen />
      </TestProviders>,
    );
  });
  return renderer;
}

function button(renderer: ReactTestRenderer, title: string) {
  const b = renderer.root.findAllByType(ThemedButton).find(x => x.props.title === title);
  if (!b) throw new Error(`Button "${title}" not found`);
  return b;
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

function pressByText(renderer: ReactTestRenderer, text: string) {
  const node = renderer.root.find(
    (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === text),
  );
  act(() => {
    (node.props as { onPress: () => void }).onPress();
  });
}

describe('RoleSelectScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'user1' };
  });

  describe('"I\'m an Owner"', () => {
    it('writes nothing yet — it opens the recovery form in owner-setup mode', async () => {
      const renderer = renderScreen();
      await act(async () => {
        await button(renderer, "I'm an Owner").props.onPress();
      });
      expect(setDoc).not.toHaveBeenCalled();
      expect(allText(renderer)).toContain('Secure your account');
      expect(renderer.root.findAllByType(TextField)).toHaveLength(4); // phone + PIN + confirm + optional email
    });

    it('the back arrow returns to the role choice with nothing saved', async () => {
      const renderer = renderScreen();
      await act(async () => {
        await button(renderer, "I'm an Owner").props.onPress();
      });
      act(() => {
        renderer.root.findByType(NavBar).props.onBack();
      });
      expect(allText(renderer)).toContain('Welcome to UnitHub');
      expect(setDoc).not.toHaveBeenCalled();
      expect(httpsCallable).not.toHaveBeenCalled();
    });

    it('Save grants the owner role together with the PIN, in one setRecoveryCredential call', async () => {
      const mockCallable = jest.fn(() => Promise.resolve({ data: { uid: 'user1' } }));
      jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
      const renderer = renderScreen();
      await act(async () => {
        await button(renderer, "I'm an Owner").props.onPress();
      });

      const field = (label: string) => renderer.root.findAllByType(TextField).find(f => f.props.label === label)!;
      act(() => field('Phone number').props.onChangeText('9876543210'));
      act(() => field('6-digit PIN').props.onChangeText('123456'));
      act(() => field('Confirm PIN').props.onChangeText('123456'));
      await act(async () => {
        await button(renderer, 'Save').props.onPress();
      });

      expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), 'setRecoveryCredential');
      expect(mockCallable).toHaveBeenCalledWith({ phone: '+919876543210', pin: '123456', becomeOwner: true });
      expect(setDoc).not.toHaveBeenCalled();
    });
  });

  it('writes roles: ["tenant"] when "I\'m a Tenant" is pressed', async () => {
    const renderer = renderScreen();
    await act(async () => {
      await button(renderer, "I'm a Tenant").props.onPress();
    });
    expect(setDoc).toHaveBeenCalledWith(expect.anything(), { id: 'user1', roles: ['tenant'] });
  });

  it('shows an error and re-enables the buttons when the write fails', async () => {
    jest.mocked(setDoc).mockRejectedValueOnce(new Error('offline'));
    const renderer = renderScreen();

    await act(async () => {
      await button(renderer, "I'm a Tenant").props.onPress();
    });

    expect(allText(renderer)).toContain('offline');
    expect(button(renderer, "I'm a Tenant").props.disabled).toBe(false);
  });

  describe('dev sign-in-as-seed (__DEV__ only)', () => {
    function revealDevTools(renderer: ReactTestRenderer) {
      const title = renderer.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onLongPress === 'function' &&
          n.findAllByType(ThemedText).some(t => t.props.children === 'Welcome to UnitHub'),
      );
      act(() => {
        (title.props as { onLongPress: () => void }).onLongPress();
      });
    }

    it('keeps the seeded-account buttons hidden until the title is long-pressed', () => {
      const renderer = renderScreen();
      expect(renderer.root.findAllByType(ThemedButton).some(b => b.props.title === 'owner-demo')).toBe(false);
      revealDevTools(renderer);
      expect(button(renderer, 'owner-demo')).toBeDefined();
    });

    it('calls devSignInAsSeed then signInWithCustomToken for the pressed seed account', async () => {
      const mockCallable = jest.fn(() => Promise.resolve({ data: { customToken: 'tok123' } }));
      jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
      const renderer = renderScreen();
      revealDevTools(renderer);

      await act(async () => {
        await button(renderer, 'owner-demo').props.onPress();
      });

      expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), 'devSignInAsSeed');
      expect(mockCallable).toHaveBeenCalledWith({ uid: 'owner-demo' });
      expect(signInWithCustomToken).toHaveBeenCalledWith(expect.anything(), 'tok123');
    });

    it('shows an error and re-enables the buttons when devSignInAsSeed fails', async () => {
      const mockCallable = jest.fn(() => Promise.reject(new Error('This is only available against the emulator.')));
      jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
      const renderer = renderScreen();
      revealDevTools(renderer);

      await act(async () => {
        await button(renderer, 'tenant-demo').props.onPress();
      });

      expect(allText(renderer)).toContain('This is only available against the emulator.');
      expect(button(renderer, 'tenant-demo').props.disabled).toBe(false);
    });
  });

  describe('account recovery link', () => {
    it('shows RecoverAccountScreen\'s fields when "Recover with phone number and PIN" is pressed', () => {
      const renderer = renderScreen();
      pressByText(renderer, 'Recover with phone number and PIN');
      expect(allText(renderer)).toContain('Recover your account');
      expect(renderer.root.findAllByType(TextField)).toHaveLength(2); // phone + PIN
    });

    it('also offers email sign-in for owners who secured their account with email', () => {
      const renderer = renderScreen();
      pressByText(renderer, 'Already have an account? Sign in with email');
      expect(renderer.root.findAllByType(TextField).map(f => f.props.label)).toEqual(
        expect.arrayContaining([expect.stringMatching(/email/i), expect.stringMatching(/password/i)]),
      );
    });

    it('lets the recovery screen switch to email + password, and back', () => {
      const renderer = renderScreen();
      pressByText(renderer, 'Recover with phone number and PIN');
      pressByText(renderer, 'Use email and password instead');
      expect(renderer.root.findAllByType(TextField).map(f => f.props.label)).toEqual(
        expect.arrayContaining([expect.stringMatching(/email/i), expect.stringMatching(/password/i)]),
      );
      expect(allText(renderer)).toContain('Forgot password?');
      act(() => {
        renderer.root.findByType(NavBar).props.onBack();
      });
      expect(allText(renderer)).toContain('Recover your account');
    });

    it('returns to the role choice from the back arrow', () => {
      const renderer = renderScreen();
      pressByText(renderer, 'Recover with phone number and PIN');
      act(() => {
        renderer.root.findByType(NavBar).props.onBack();
      });
      expect(allText(renderer)).toContain('Welcome to UnitHub');
    });
  });
});
