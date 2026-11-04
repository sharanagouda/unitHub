import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { getAuth, signInWithCustomToken } from '@react-native-firebase/auth';
import { setDoc } from '@react-native-firebase/firestore';
import { httpsCallable } from '@react-native-firebase/functions';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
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

  it('writes roles: ["owner"] with no phone field when "I\'m an Owner" is pressed', async () => {
    const renderer = renderScreen();
    await act(async () => {
      await button(renderer, "I'm an Owner").props.onPress();
    });
    expect(setDoc).toHaveBeenCalledWith(expect.anything(), { id: 'user1', roles: ['owner'] });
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
      await button(renderer, "I'm an Owner").props.onPress();
    });

    expect(allText(renderer)).toContain('offline');
    expect(button(renderer, "I'm an Owner").props.disabled).toBe(false);
  });

  describe('dev sign-in-as-seed (__DEV__ only)', () => {
    it('calls devSignInAsSeed then signInWithCustomToken for the pressed seed account', async () => {
      const mockCallable = jest.fn(() => Promise.resolve({ data: { customToken: 'tok123' } }));
      jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
      const renderer = renderScreen();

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

      await act(async () => {
        await button(renderer, 'tenant-demo').props.onPress();
      });

      expect(allText(renderer)).toContain('This is only available against the emulator.');
      expect(button(renderer, 'tenant-demo').props.disabled).toBe(false);
    });
  });

  describe('account recovery link', () => {
    it('shows RecoverAccountScreen\'s fields when "Already have an owner account? Recover it" is pressed', () => {
      const renderer = renderScreen();
      pressByText(renderer, 'Already have an owner account? Recover it');
      expect(allText(renderer)).toContain('Recover your account');
      expect(renderer.root.findAllByType(TextField)).toHaveLength(2); // phone + PIN
    });

    it('returns to the role choice when "Back" is pressed', () => {
      const renderer = renderScreen();
      pressByText(renderer, 'Already have an owner account? Recover it');
      act(() => {
        button(renderer, 'Back').props.onPress();
      });
      expect(allText(renderer)).toContain('Welcome to UnitHub');
    });
  });
});
