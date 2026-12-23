import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { getAuth, linkWithCredential } from '@react-native-firebase/auth';
import { setDoc } from '@react-native-firebase/firestore';
import { httpsCallable } from '@react-native-firebase/functions';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { NavBar } from '@ui/components/NavBar';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeUser } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { SetRecoveryScreen } from '../SetRecoveryScreen';

const fakeAuth = { currentUser: null as { uid: string; email?: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

function renderScreen(
  navigation?: { goBack: () => void },
  extra: { onBack?: () => void; becomeOwner?: boolean } = {},
): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <SetRecoveryScreen {...(navigation ? { navigation } : {})} {...extra} />
      </TestProviders>,
    );
  });
  return renderer;
}

function fieldLabeled(renderer: ReactTestRenderer, label: string) {
  const field = renderer.root.findAllByType(TextField).find(f => f.props.label === label);
  if (!field) throw new Error(`No TextField labeled "${label}"`);
  return field;
}

function saveButton(renderer: ReactTestRenderer) {
  const button = renderer.root.findAllByType(ThemedButton)[0];
  if (!button) throw new Error('Save button not found');
  return button;
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

describe('SetRecoveryScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = null;
    installFakeFirestore({ users: [] });
  });

  it('disables "Save" until phone, PIN and confirm PIN are all valid and matching', () => {
    const renderer = renderScreen();
    expect(saveButton(renderer).props.disabled).toBe(true);

    act(() => fieldLabeled(renderer, 'Phone number').props.onChangeText('9876543210'));
    expect(saveButton(renderer).props.disabled).toBe(true);

    act(() => fieldLabeled(renderer, '6-digit PIN').props.onChangeText('123456'));
    expect(saveButton(renderer).props.disabled).toBe(true); // confirm not entered yet

    act(() => fieldLabeled(renderer, 'Confirm PIN').props.onChangeText('654321'));
    expect(saveButton(renderer).props.disabled).toBe(true); // mismatched

    act(() => fieldLabeled(renderer, 'Confirm PIN').props.onChangeText('123456'));
    expect(saveButton(renderer).props.disabled).toBe(false);
  });

  it('calls setRecoveryCredential with the full +91 phone and PIN', async () => {
    const mockCallable = jest.fn(() => Promise.resolve({ data: { uid: 'owner1' } }));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    const renderer = renderScreen();

    act(() => fieldLabeled(renderer, 'Phone number').props.onChangeText('9876543210'));
    act(() => fieldLabeled(renderer, '6-digit PIN').props.onChangeText('123456'));
    act(() => fieldLabeled(renderer, 'Confirm PIN').props.onChangeText('123456'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), 'setRecoveryCredential');
    expect(mockCallable).toHaveBeenCalledWith({ phone: '+919876543210', pin: '123456' });
  });

  it('shows the server\'s error message and stays on the form when the write fails', async () => {
    const mockCallable = jest.fn(() => Promise.reject(new Error('This phone number is already used for another account’s recovery.')));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    const renderer = renderScreen();

    act(() => fieldLabeled(renderer, 'Phone number').props.onChangeText('9876543210'));
    act(() => fieldLabeled(renderer, '6-digit PIN').props.onChangeText('123456'));
    act(() => fieldLabeled(renderer, 'Confirm PIN').props.onChangeText('123456'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(allText(renderer)).toContain('This phone number is already used for another account’s recovery.');
  });

  describe('optional email', () => {
    function fillPin(renderer: ReactTestRenderer) {
      act(() => fieldLabeled(renderer, 'Phone number').props.onChangeText('9876543210'));
      act(() => fieldLabeled(renderer, '6-digit PIN').props.onChangeText('123456'));
      act(() => fieldLabeled(renderer, 'Confirm PIN').props.onChangeText('123456'));
    }

    it('saves with the email left empty, without touching it', async () => {
      const mockCallable = jest.fn(() => Promise.resolve({ data: { uid: 'owner1' } }));
      jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
      fakeAuth.currentUser = { uid: 'owner1' };
      const renderer = renderScreen();
      fillPin(renderer);
      await act(async () => saveButton(renderer).props.onPress());
      expect(linkWithCredential).not.toHaveBeenCalled();
      expect(mockCallable).toHaveBeenCalled();
    });

    it('needs a valid email and a password once an email is typed', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      const renderer = renderScreen();
      fillPin(renderer);
      act(() => fieldLabeled(renderer, 'Email').props.onChangeText('not-an-email'));
      expect(saveButton(renderer).props.disabled).toBe(true);
      act(() => fieldLabeled(renderer, 'Email').props.onChangeText('owner@example.com'));
      expect(saveButton(renderer).props.disabled).toBe(true); // no password yet
      act(() => fieldLabeled(renderer, 'Password').props.onChangeText('secret1'));
      expect(saveButton(renderer).props.disabled).toBe(false);
    });

    it('attaches the email first, then saves the PIN and records the email', async () => {
      const mockCallable = jest.fn(() => Promise.resolve({ data: { uid: 'owner1' } }));
      jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
      fakeAuth.currentUser = { uid: 'owner1' };
      const renderer = renderScreen();
      fillPin(renderer);
      act(() => fieldLabeled(renderer, 'Email').props.onChangeText(' Owner@Example.com '));
      act(() => fieldLabeled(renderer, 'Password').props.onChangeText('secret1'));
      await act(async () => saveButton(renderer).props.onPress());
      expect(linkWithCredential).toHaveBeenCalled();
      expect(mockCallable).toHaveBeenCalled();
      expect(setDoc).toHaveBeenCalledWith(expect.anything(), { email: 'owner@example.com' }, { merge: true });
    });

    it('stops before the PIN if the email is refused', async () => {
      const mockCallable = jest.fn(() => Promise.resolve({ data: { uid: 'owner1' } }));
      jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
      jest.mocked(linkWithCredential).mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'auth/email-already-in-use' }));
      fakeAuth.currentUser = { uid: 'owner1' };
      const renderer = renderScreen();
      fillPin(renderer);
      act(() => fieldLabeled(renderer, 'Email').props.onChangeText('owner@example.com'));
      act(() => fieldLabeled(renderer, 'Password').props.onChangeText('secret1'));
      await act(async () => saveButton(renderer).props.onPress());
      expect(mockCallable).not.toHaveBeenCalled();
      expect(allText(renderer).length).toBeGreaterThan(0);
      expect(renderer.root.findAllByProps({ variant: 'error' }).length).toBeGreaterThan(0);
    });

    it('is not offered when the account already has an email', () => {
      fakeAuth.currentUser = { uid: 'owner1', email: 'owner@example.com' };
      const renderer = renderScreen();
      expect(renderer.root.findAllByType(TextField).map(f => f.props.label)).not.toContain('Email');
    });
  });

  describe('becomeOwner mode', () => {
    it('passes becomeOwner: true so the role is granted in the same write', async () => {
      const mockCallable = jest.fn(() => Promise.resolve({ data: { uid: 'user1' } }));
      jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
      const goBack = jest.fn();
      const renderer = renderScreen({ goBack }, { becomeOwner: true });

      act(() => fieldLabeled(renderer, 'Phone number').props.onChangeText('9876543210'));
      act(() => fieldLabeled(renderer, '6-digit PIN').props.onChangeText('123456'));
      act(() => fieldLabeled(renderer, 'Confirm PIN').props.onChangeText('123456'));
      await act(async () => {
        await saveButton(renderer).props.onPress();
      });

      expect(mockCallable).toHaveBeenCalledWith({ phone: '+919876543210', pin: '123456', becomeOwner: true });
      expect(goBack).toHaveBeenCalled();
    });

    it("prefills the tenant's saved contact number when there's no recovery phone yet", () => {
      fakeAuth.currentUser = { uid: 'tenant1' };
      installFakeFirestore({ users: [fakeUser({ id: 'tenant1', roles: ['tenant'], phone: '+919812345678' })] });
      const renderer = renderScreen({ goBack: jest.fn() }, { becomeOwner: true });
      expect(fieldLabeled(renderer, 'Phone number').props.value).toBe('9812345678');
      // Still editable: typing replaces it.
      act(() => fieldLabeled(renderer, 'Phone number').props.onChangeText('9000000001'));
      expect(fieldLabeled(renderer, 'Phone number').props.value).toBe('9000000001');
    });

    it('shows a top bar with a back arrow (no Back button) when rendered outside a navigator', () => {
      const onBack = jest.fn();
      const renderer = renderScreen(undefined, { onBack, becomeOwner: true });
      expect(renderer.root.findAllByType(ThemedButton).find(b => b.props.title === 'Back')).toBeUndefined();
      const bar = renderer.root.findByType(NavBar);
      expect(bar.props.title).toBe('Secure your account');
      act(() => {
        bar.props.onBack();
      });
      expect(onBack).toHaveBeenCalled();
    });
  });

  describe('changing an already-set credential', () => {
    beforeEach(() => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner'], recoveryPhone: '+919876543210' })] });
    });

    it('shows "Update your recovery PIN" copy and prefills the existing phone, with a blank PIN', () => {
      const renderer = renderScreen();
      expect(allText(renderer)).toContain('Update your recovery PIN');
      expect(fieldLabeled(renderer, 'Phone number').props.value).toBe('9876543210');
      expect(fieldLabeled(renderer, '6-digit PIN').props.value).toBe('');
    });

    it('still requires typing a fresh PIN and confirm PIN to re-enable Save', () => {
      const renderer = renderScreen();
      expect(saveButton(renderer).props.disabled).toBe(true); // phone pre-filled, but PIN isn't

      act(() => fieldLabeled(renderer, '6-digit PIN').props.onChangeText('654321'));
      act(() => fieldLabeled(renderer, 'Confirm PIN').props.onChangeText('654321'));
      expect(saveButton(renderer).props.disabled).toBe(false);
    });

    it('shows no "Cancel" button when reached via the mandatory bootstrap path (no navigation prop)', () => {
      const renderer = renderScreen();
      expect(renderer.root.findAllByType(ThemedButton).some(b => b.props.title === 'Cancel')).toBe(false);
    });

    it('shows "Cancel" and calls navigation.goBack() when reached from More', () => {
      const goBack = jest.fn();
      const renderer = renderScreen({ goBack });
      const cancelButton = renderer.root.findAllByType(ThemedButton).find(b => b.props.title === 'Cancel');
      expect(cancelButton).toBeDefined();

      act(() => {
        (cancelButton?.props as { onPress: () => void }).onPress();
      });
      expect(goBack).toHaveBeenCalled();
    });

    it('calls navigation.goBack() after a successful save when reached from More', async () => {
      const mockCallable = jest.fn(() => Promise.resolve({ data: { uid: 'owner1' } }));
      jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
      const goBack = jest.fn();
      const renderer = renderScreen({ goBack });

      act(() => fieldLabeled(renderer, '6-digit PIN').props.onChangeText('654321'));
      act(() => fieldLabeled(renderer, 'Confirm PIN').props.onChangeText('654321'));
      await act(async () => {
        await saveButton(renderer).props.onPress();
      });

      expect(mockCallable).toHaveBeenCalledWith({ phone: '+919876543210', pin: '654321' });
      expect(goBack).toHaveBeenCalled();
    });
  });
});
