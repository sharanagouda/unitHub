import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { httpsCallable } from '@react-native-firebase/functions';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../testUtils/providers';
import { VoidPaymentScreen } from '../VoidPaymentScreen';

function renderScreen(paymentId = 'pay1') {
  const navigation = { goBack: jest.fn() };
  const route = { params: { paymentId } };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <VoidPaymentScreen route={route} navigation={navigation} />
      </TestProviders>,
    );
  });
  return { renderer, navigation };
}

function reasonField(renderer: ReactTestRenderer) {
  return renderer.root.findByType(TextField);
}

function voidButton(renderer: ReactTestRenderer) {
  const button = renderer.root.findAllByType(ThemedButton)[0];
  if (!button) throw new Error('Void button not found');
  return button;
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

describe('VoidPaymentScreen', () => {
  it('disables "Void payment" until a reason is entered', () => {
    const { renderer } = renderScreen();
    expect(voidButton(renderer).props.disabled).toBe(true);

    act(() => reasonField(renderer).props.onChangeText('Entered against the wrong month'));
    expect(voidButton(renderer).props.disabled).toBe(false);
  });

  it('calls voidPayment with the trimmed reason, and navigates back on success', async () => {
    const mockCallable = jest.fn(() => Promise.resolve({ data: { paymentId: 'pay1' } }));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    const { renderer, navigation } = renderScreen('pay1');

    act(() => reasonField(renderer).props.onChangeText('  Entered against the wrong month  '));

    await act(async () => {
      await voidButton(renderer).props.onPress();
    });

    expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), 'voidPayment');
    expect(mockCallable).toHaveBeenCalledWith({ paymentId: 'pay1', reason: 'Entered against the wrong month' });
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('shows the server\'s error message and stays on the form when voidPayment fails', async () => {
    const mockCallable = jest.fn(() => Promise.reject(new Error('This payment has already been voided.')));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    const { renderer, navigation } = renderScreen('pay1');

    act(() => reasonField(renderer).props.onChangeText('typo'));

    await act(async () => {
      await voidButton(renderer).props.onPress();
    });

    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(allText(renderer)).toContain('This payment has already been voided.');
  });
});
