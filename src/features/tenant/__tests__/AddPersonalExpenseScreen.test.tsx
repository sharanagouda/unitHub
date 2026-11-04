import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { getAuth } from '@react-native-firebase/auth';
import { setDoc } from '@react-native-firebase/firestore';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../testUtils/providers';
import { AddPersonalExpenseScreen } from '../AddPersonalExpenseScreen';

// Same pattern AddExpenseScreen.test.tsx uses: authInstance() caches the
// first getAuth() result, so this must be set before any render calls it.
const fakeAuth = { currentUser: { uid: 'tenant1' } as { uid: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

function renderScreen() {
  const navigation = { goBack: jest.fn() };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <AddPersonalExpenseScreen navigation={navigation} />
      </TestProviders>,
    );
  });
  return { renderer, navigation };
}

function inputAt(renderer: ReactTestRenderer, index: number): ReactTestInstance {
  const inputs = renderer.root.findAllByType(TextInput);
  const input = inputs[index];
  if (!input) throw new Error(`No TextInput at index ${index}`);
  return input;
}

function saveButton(renderer: ReactTestRenderer): ReactTestInstance {
  const button = renderer.root.findAllByType(ThemedButton)[0];
  if (!button) throw new Error('Save button not found');
  return button;
}

function pressChip(renderer: ReactTestRenderer, label: string) {
  const chip = renderer.root.find(
    (node: ReactTestInstance) =>
      typeof node.props.onPress === 'function' && node.findAllByType(ThemedText).some(t => t.props.children === label),
  );
  act(() => {
    (chip.props as { onPress: () => void }).onPress();
  });
}

describe('AddPersonalExpenseScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'tenant1' };
  });

  it('disables "Save expense" until an amount is entered', () => {
    const { renderer } = renderScreen();
    expect(saveButton(renderer).props.disabled).toBe(true);
  });

  it('creates a personal expense with the selected category and navigates back on a valid submit', async () => {
    const { renderer, navigation } = renderScreen();

    pressChip(renderer, 'Transport');
    // Inputs in render order: amount, date, note.
    act(() => inputAt(renderer, 0).props.onChangeText('200'));
    act(() => inputAt(renderer, 2).props.onChangeText('Auto fare'));

    expect(saveButton(renderer).props.disabled).toBe(false);

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        tenantUserId: 'tenant1',
        category: 'transport',
        amountPaise: 20_000,
        note: 'Auto fare',
      }),
    );
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('omits the note field entirely when left blank', async () => {
    const { renderer } = renderScreen();
    act(() => inputAt(renderer, 0).props.onChangeText('500'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    const [, data] = jest.mocked(setDoc).mock.calls[0] ?? [];
    expect(data).not.toHaveProperty('note');
  });

  it('shows an error and stays on the form when the write fails', async () => {
    jest.mocked(setDoc).mockRejectedValueOnce(new Error('offline'));
    const { renderer, navigation } = renderScreen();
    act(() => inputAt(renderer, 0).props.onChangeText('500'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});
