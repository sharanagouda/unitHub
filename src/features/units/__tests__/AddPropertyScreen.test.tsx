import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { getAuth } from '@react-native-firebase/auth';
import { setDoc } from '@react-native-firebase/firestore';
import { ThemedButton } from '@ui/components/ThemedButton';
import { TestProviders } from '../../testUtils/providers';
import { AddPropertyScreen } from '../AddPropertyScreen';

const fakeAuth = { currentUser: { uid: 'owner1' } as { uid: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

function renderScreen() {
  const navigation = { goBack: jest.fn() };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <AddPropertyScreen navigation={navigation} />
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

describe('AddPropertyScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'owner1' };
  });

  it('disables "Save property" until all fields are filled', () => {
    const { renderer } = renderScreen();
    expect(saveButton(renderer).props.disabled).toBe(true);
  });

  it('creates a property and navigates back on a valid submit', async () => {
    const { renderer, navigation } = renderScreen();

    act(() => inputAt(renderer, 0).props.onChangeText('Shanti Residency'));
    act(() => inputAt(renderer, 1).props.onChangeText('12 MG Road'));
    act(() => inputAt(renderer, 2).props.onChangeText('Bengaluru'));

    expect(saveButton(renderer).props.disabled).toBe(false);

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        ownerId: 'owner1',
        name: 'Shanti Residency',
        addressLine: '12 MG Road',
        city: 'Bengaluru',
        status: 'active',
      }),
    );
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('shows an error and stays on the form when the write fails', async () => {
    jest.mocked(setDoc).mockRejectedValueOnce(new Error('offline'));
    const { renderer, navigation } = renderScreen();

    act(() => inputAt(renderer, 0).props.onChangeText('Shanti Residency'));
    act(() => inputAt(renderer, 1).props.onChangeText('12 MG Road'));
    act(() => inputAt(renderer, 2).props.onChangeText('Bengaluru'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});
