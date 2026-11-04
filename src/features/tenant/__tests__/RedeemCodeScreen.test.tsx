import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { httpsCallable } from '@react-native-firebase/functions';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../testUtils/providers';
import { RedeemCodeScreen } from '../RedeemCodeScreen';

function renderScreen() {
  const navigation = { goBack: jest.fn() };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <RedeemCodeScreen navigation={navigation} />
      </TestProviders>,
    );
  });
  return { renderer, navigation };
}

function codeField(renderer: ReactTestRenderer) {
  return renderer.root.findByType(TextField);
}

function linkButton(renderer: ReactTestRenderer) {
  const button = renderer.root.findAllByType(ThemedButton)[0];
  if (!button) throw new Error('Link button not found');
  return button;
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

describe('RedeemCodeScreen', () => {
  it('disables "Link" until a full 6-character code is entered', () => {
    const { renderer } = renderScreen();
    expect(linkButton(renderer).props.disabled).toBe(true);

    act(() => codeField(renderer).props.onChangeText('A3F9K'));
    expect(linkButton(renderer).props.disabled).toBe(true);

    act(() => codeField(renderer).props.onChangeText('A3F9K2'));
    expect(linkButton(renderer).props.disabled).toBe(false);
  });

  it('uppercases and strips non-alphanumeric characters as typed', () => {
    const { renderer } = renderScreen();
    act(() => codeField(renderer).props.onChangeText('a3f-9k2extra'));
    expect(codeField(renderer).props.value).toBe('A3F9K2');
  });

  it('calls redeemLinkCode with the code, then goes back on success', async () => {
    const mockCallable = jest.fn(() => Promise.resolve({ data: { tenancyId: 't1', unitId: 'unit1' } }));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    const { renderer, navigation } = renderScreen();

    act(() => codeField(renderer).props.onChangeText('A3F9K2'));
    await act(async () => {
      await linkButton(renderer).props.onPress();
    });

    expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), 'redeemLinkCode');
    expect(mockCallable).toHaveBeenCalledWith({ code: 'A3F9K2' });
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('shows the server\'s error message and stays on the form when redeemLinkCode fails', async () => {
    const mockCallable = jest.fn(() => Promise.reject(new Error('This code has expired. Ask your owner for a new one.')));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    const { renderer, navigation } = renderScreen();

    act(() => codeField(renderer).props.onChangeText('A3F9K2'));
    await act(async () => {
      await linkButton(renderer).props.onPress();
    });

    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(allText(renderer)).toContain('This code has expired. Ask your owner for a new one.');
  });
});
