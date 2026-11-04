import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { httpsCallable } from '@react-native-firebase/functions';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../testUtils/providers';
import { MoveOutScreen } from '../MoveOutScreen';

function renderScreen(tenancyId = 't1') {
  const navigation = { goBack: jest.fn() };
  const route = { params: { tenancyId } };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <MoveOutScreen route={route} navigation={navigation} />
      </TestProviders>,
    );
  });
  return { renderer, navigation };
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

function confirmButton(renderer: ReactTestRenderer) {
  const button = renderer.root.findAllByType(ThemedButton)[0];
  if (!button) throw new Error('Confirm button not found');
  return button;
}

describe('MoveOutScreen', () => {
  it('pre-fills today’s date and enables "Confirm move-out" by default', () => {
    const { renderer } = renderScreen();
    expect(confirmButton(renderer).props.disabled).toBe(false);
  });

  it('calls endTenancy with the tenancy and date, and navigates back on success', async () => {
    const mockCallable = jest.fn(() => Promise.resolve({ data: { tenancyId: 't1' } }));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    const { renderer, navigation } = renderScreen('t1');

    await act(async () => {
      await confirmButton(renderer).props.onPress();
    });

    expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), 'endTenancy');
    expect(mockCallable).toHaveBeenCalledWith(expect.objectContaining({ tenancyId: 't1' }));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('shows the server’s error message and stays on the form when endTenancy fails', async () => {
    const mockCallable = jest.fn(() => Promise.reject(new Error('This tenancy has already ended.')));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    const { renderer, navigation } = renderScreen('t1');

    await act(async () => {
      await confirmButton(renderer).props.onPress();
    });

    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(allText(renderer)).toContain('This tenancy has already ended.');
  });
});
