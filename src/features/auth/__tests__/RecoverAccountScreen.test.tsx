import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { signInWithCustomToken } from '@react-native-firebase/auth';
import { httpsCallable } from '@react-native-firebase/functions';
import { NavBar } from '@ui/components/NavBar';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../testUtils/providers';
import { RecoverAccountScreen } from '../RecoverAccountScreen';

function renderScreen(onBack = jest.fn()) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <RecoverAccountScreen onBack={onBack} />
      </TestProviders>,
    );
  });
  return { renderer, onBack };
}

function fieldLabeled(renderer: ReactTestRenderer, label: string) {
  const field = renderer.root.findAllByType(TextField).find(f => f.props.label === label);
  if (!field) throw new Error(`No TextField labeled "${label}"`);
  return field;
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

describe('RecoverAccountScreen', () => {
  it('disables "Recover" until phone and PIN are both the right length', () => {
    const { renderer } = renderScreen();
    expect(button(renderer, 'Recover').props.disabled).toBe(true);

    act(() => fieldLabeled(renderer, 'Phone number').props.onChangeText('9876543210'));
    expect(button(renderer, 'Recover').props.disabled).toBe(true);

    act(() => fieldLabeled(renderer, '6-digit PIN').props.onChangeText('123456'));
    expect(button(renderer, 'Recover').props.disabled).toBe(false);
  });

  it('calls recoverAccount then signInWithCustomToken on success', async () => {
    const mockCallable = jest.fn(() => Promise.resolve({ data: { customToken: 'tok123' } }));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    const { renderer } = renderScreen();

    act(() => fieldLabeled(renderer, 'Phone number').props.onChangeText('9876543210'));
    act(() => fieldLabeled(renderer, '6-digit PIN').props.onChangeText('123456'));

    await act(async () => {
      await button(renderer, 'Recover').props.onPress();
    });

    expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), 'recoverAccount');
    expect(mockCallable).toHaveBeenCalledWith({ phone: '+919876543210', pin: '123456' });
    expect(signInWithCustomToken).toHaveBeenCalledWith(expect.anything(), 'tok123');
  });

  it('shows the server\'s generic error message and stays on the form on a wrong PIN', async () => {
    const mockCallable = jest.fn(() => Promise.reject(new Error('Phone number or PIN is incorrect.')));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    const { renderer } = renderScreen();

    act(() => fieldLabeled(renderer, 'Phone number').props.onChangeText('9876543210'));
    act(() => fieldLabeled(renderer, '6-digit PIN').props.onChangeText('000000'));

    await act(async () => {
      await button(renderer, 'Recover').props.onPress();
    });

    expect(allText(renderer)).toContain('Phone number or PIN is incorrect.');
  });

  it('calls onBack from the top bar back arrow', () => {
    const { renderer, onBack } = renderScreen();
    const bar = renderer.root.findByType(NavBar);
    expect(bar.props.title).toBe('Recover your account');
    act(() => {
      bar.props.onBack();
    });
    expect(onBack).toHaveBeenCalled();
  });
});
