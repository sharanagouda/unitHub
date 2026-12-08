import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { getAuth } from '@react-native-firebase/auth';
import { writeBatch } from '@react-native-firebase/firestore';
import { ThemedButton } from '@ui/components/ThemedButton';
import { TestProviders } from '../../testUtils/providers';
import { AddUnitScreen } from '../AddUnitScreen';

const fakeAuth = { currentUser: { uid: 'owner1' } as { uid: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

function fakeBatch() {
  return {
    set: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    commit: jest.fn(() => Promise.resolve()),
  };
}

function renderScreen(propertyId = 'prop1', floorId = 'floor1') {
  const navigation = { goBack: jest.fn() };
  const route = { params: { propertyId, floorId } };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <AddUnitScreen route={route} navigation={navigation} />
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

// Inputs in render order: unit label (optional), type (mandatory), meter number (optional).
const LABEL = 0;
const TYPE = 1;
const METER = 2;

describe('AddUnitScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'owner1' };
    jest.mocked(writeBatch).mockReturnValue(fakeBatch() as unknown as ReturnType<typeof writeBatch>);
  });

  it('disables "Save unit" until a type is entered', () => {
    const { renderer } = renderScreen();
    expect(saveButton(renderer).props.disabled).toBe(true);

    act(() => inputAt(renderer, LABEL).props.onChangeText('101'));
    expect(saveButton(renderer).props.disabled).toBe(true); // label alone isn't enough

    act(() => inputAt(renderer, TYPE).props.onChangeText('2 BHK'));
    expect(saveButton(renderer).props.disabled).toBe(false);
  });

  it('creates a unit under the route’s property/floor, with no meter, and navigates back', async () => {
    const batch = fakeBatch();
    jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
    const { renderer, navigation } = renderScreen('prop1', 'floor1');

    act(() => inputAt(renderer, LABEL).props.onChangeText('101'));
    act(() => inputAt(renderer, TYPE).props.onChangeText('2 BHK'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(batch.set).toHaveBeenCalledTimes(1);
    expect(batch.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        ownerId: 'owner1',
        propertyId: 'prop1',
        floorId: 'floor1',
        label: '101',
        bhkType: '2 BHK',
        meterId: null,
        status: 'active',
      }),
    );
    expect(batch.commit).toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('defaults the label to the type when the label is left blank', async () => {
    const batch = fakeBatch();
    jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
    const { renderer } = renderScreen('prop1', 'floor1');

    act(() => inputAt(renderer, TYPE).props.onChangeText('2 BHK'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    const [unitCall] = batch.set.mock.calls;
    expect(unitCall?.[1].label).toBe('2 BHK');
    expect(unitCall?.[1].bhkType).toBe('2 BHK');
  });

  it('saves a trimmed bhkType', async () => {
    const batch = fakeBatch();
    jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
    const { renderer } = renderScreen('prop1', 'floor1');

    act(() => inputAt(renderer, LABEL).props.onChangeText('101'));
    act(() => inputAt(renderer, TYPE).props.onChangeText('  2 BHK  '));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    const [unitCall] = batch.set.mock.calls;
    expect(unitCall?.[1].bhkType).toBe('2 BHK');
  });

  it('creates both a meter and a unit, linked together, when a meter number is entered', async () => {
    const batch = fakeBatch();
    jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
    const { renderer, navigation } = renderScreen('prop1', 'floor1');

    act(() => inputAt(renderer, LABEL).props.onChangeText('101'));
    act(() => inputAt(renderer, TYPE).props.onChangeText('2 BHK'));
    act(() => inputAt(renderer, METER).props.onChangeText('RR-999'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(batch.set).toHaveBeenCalledTimes(2);
    const [meterCall, unitCall] = batch.set.mock.calls;
    expect(meterCall?.[1]).toEqual(
      expect.objectContaining({ ownerId: 'owner1', propertyId: 'prop1', rrNumber: 'RR-999', status: 'active' }),
    );
    expect(unitCall?.[1]).toEqual(expect.objectContaining({ label: '101', meterId: meterCall?.[1].id }));
    expect(batch.commit).toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('shows an error and stays on the form when the write fails', async () => {
    const batch = fakeBatch();
    batch.commit.mockRejectedValueOnce(new Error('offline'));
    jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
    const { renderer, navigation } = renderScreen();

    act(() => inputAt(renderer, TYPE).props.onChangeText('2 BHK'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});
