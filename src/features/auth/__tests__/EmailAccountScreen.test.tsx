import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { linkWithCredential, sendPasswordResetEmail, signInWithEmailAndPassword } from '@react-native-firebase/auth';
import { getAuth } from '@react-native-firebase/auth';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { NavBar } from '@ui/components/NavBar';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../testUtils/providers';
import { EmailAccountScreen, type EmailAccountMode } from '../EmailAccountScreen';

const fakeAuth = { currentUser: { uid: 'anon1' } as { uid: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

function render(mode: EmailAccountMode, props: { onBack?: () => void; onAttached?: (e: string) => Promise<void> } = {}) {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <EmailAccountScreen mode={mode} {...props} />
      </TestProviders>,
    );
  });
  const field = (label: string) => r.root.findAllByType(TextField).find(f => f.props.label === label)!;
  const button = (title: string) => r.root.findAllByType(ThemedButton).find(b => b.props.title === title);
  const type = (label: string, text: string) => act(() => field(label).props.onChangeText(text));
  const texts = () => r.root.findAllByType(ThemedText).map(n => (typeof n.props.children === 'string' ? n.props.children : ''));
  return { r, renderer: r, field, button, type, texts };
}

describe('EmailAccountScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'anon1' };
  });

  describe('create', () => {
    it('keeps "Create account" disabled until the email is valid and passwords (6+) match', () => {
      const { button, type } = render('create');
      expect(button('Create account')!.props.disabled).toBe(true);
      type('Email', 'not-an-email');
      type('Password', 'secret1');
      type('Confirm password', 'secret1');
      expect(button('Create account')!.props.disabled).toBe(true);
      type('Email', 'me@example.com');
      type('Password', '12345');
      type('Confirm password', '12345');
      expect(button('Create account')!.props.disabled).toBe(true); // too short
      type('Password', 'secret1');
      type('Confirm password', 'secret2');
      expect(button('Create account')!.props.disabled).toBe(true); // mismatch
      type('Confirm password', 'secret1');
      expect(button('Create account')!.props.disabled).toBe(false);
    });

    it('links the email to the current account (keeping its uid), then calls onAttached with the normalized email', async () => {
      const onAttached = jest.fn(() => Promise.resolve());
      const { button, type } = render('create', { onAttached });
      type('Email', '  Me@Example.COM ');
      type('Password', 'secret1');
      type('Confirm password', 'secret1');
      await act(async () => {
        await button('Create account')!.props.onPress();
      });
      expect(linkWithCredential).toHaveBeenCalledWith(
        fakeAuth.currentUser,
        expect.objectContaining({ email: 'me@example.com', password: 'secret1' }),
      );
      expect(onAttached).toHaveBeenCalledWith('me@example.com');
    });

    it('shows a friendly message when the email already has an account, and does not write the role', async () => {
      jest.mocked(linkWithCredential).mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'auth/email-already-in-use' }));
      const onAttached = jest.fn(() => Promise.resolve());
      const { button, type, texts } = render('create', { onAttached });
      type('Email', 'me@example.com');
      type('Password', 'secret1');
      type('Confirm password', 'secret1');
      await act(async () => {
        await button('Create account')!.props.onPress();
      });
      expect(texts()).toContain('This email already has an account. Tap "Sign in" instead.');
      expect(onAttached).not.toHaveBeenCalled();
      expect(button('Create account')!.props.disabled).toBe(false);
    });

    it('shows a top bar whose back arrow calls onBack, instead of a Back button', () => {
      const onBack = jest.fn();
      const { button, renderer } = render('create', { onBack });
      expect(button('Back')).toBeUndefined();
      const bar = renderer.root.findByType(NavBar);
      expect(bar.props.title).toBe('Create your owner account');
      act(() => bar.props.onBack());
      expect(onBack).toHaveBeenCalled();
    });
  });

  describe('secure (mandatory for an existing owner)', () => {
    it('has no way back', () => {
      const { button, texts, renderer } = render('secure');
      expect(texts()).toContain('Secure your account');
      expect(button('Back')).toBeUndefined();
      expect(renderer.root.findAllByType(NavBar)).toHaveLength(0);
    });
  });

  describe('signIn', () => {
    it('signs in with email + password, no confirm field', async () => {
      const { r, button, type } = render('signIn');
      expect(r.root.findAllByType(TextField).map(f => f.props.label)).toEqual(['Email', 'Password']);
      type('Email', 'Me@Example.com');
      type('Password', 'secret1');
      await act(async () => {
        await button('Sign in')!.props.onPress();
      });
      expect(signInWithEmailAndPassword).toHaveBeenCalledWith(expect.anything(), 'me@example.com', 'secret1');
      expect(linkWithCredential).not.toHaveBeenCalled();
    });

    it('maps a wrong password to a plain message', async () => {
      jest
        .mocked(signInWithEmailAndPassword)
        .mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'auth/invalid-credential' }));
      const { button, type, texts } = render('signIn');
      type('Email', 'me@example.com');
      type('Password', 'wrongpw');
      await act(async () => {
        await button('Sign in')!.props.onPress();
      });
      expect(texts()).toContain("That email and password don't match.");
    });

    function pressForgot(r: ReactTestRenderer) {
      const node = r.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === 'Forgot password?'),
      );
      return act(async () => {
        await (node.props as { onPress: () => Promise<void> }).onPress();
      });
    }

    it('"Forgot password?" opens its own page, prefilled, and sends a reset link from there', async () => {
      const { r, type, texts, button, field } = render('signIn');
      type('Email', 'Me@Example.com');
      await pressForgot(r);
      expect(sendPasswordResetEmail).not.toHaveBeenCalled();
      expect(texts()).toContain('Reset password');
      expect(field('Email').props.value).toBe('Me@Example.com');
      expect(button('Sign in')).toBeUndefined();

      await act(async () => {
        await button('Send reset link')!.props.onPress();
      });
      expect(sendPasswordResetEmail).toHaveBeenCalledWith(expect.anything(), 'me@example.com');
      expect(texts().join(' ')).toContain('password reset link to me@example.com');

      act(() => button('Back to sign in')!.props.onPress());
      expect(button('Sign in')).toBeDefined();
    });

    it('the reset page needs a valid email before it can send', async () => {
      const { r, button } = render('signIn');
      await pressForgot(r);
      expect(button('Send reset link')!.props.disabled).toBe(true);
    });
  });
});
