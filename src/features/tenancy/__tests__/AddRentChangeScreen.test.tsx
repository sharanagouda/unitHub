import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { updateDoc } from '@react-native-firebase/firestore';
import { DateField } from '@ui/components/DateField';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeTenancy } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { AddRentChangeScreen } from '../AddRentChangeScreen';

function renderScreen(tenancyId = 't1') {
  const navigation = { goBack: jest.fn() };
  const route = { params: { tenancyId } };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <AddRentChangeScreen route={route} navigation={navigation} />
      </TestProviders>,
    );
  });
  return { renderer, navigation };
}

function rentField(renderer: ReactTestRenderer) {
  const field = renderer.root.findAllByType(TextField)[0];
  if (!field) throw new Error('Rent field not found');
  return field;
}

function dateField(renderer: ReactTestRenderer) {
  return renderer.root.findByType(DateField);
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

describe('AddRentChangeScreen', () => {
  it('shows the current rent in force', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy({ id: 't1', rentRevisions: [{ effectiveFrom: '2026-03-12', rentPaise: 1_800_000 }] })],
    });
    const { renderer } = renderScreen();
    expect(allText(renderer)).toContain('Current rent: ₹18,000');
  });

  it('disables "Save rent change" until a positive rent and valid effective date are entered', () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', moveInDate: '2026-03-12' })] });
    const { renderer } = renderScreen();
    expect(saveButton(renderer).props.disabled).toBe(true);

    act(() => rentField(renderer).props.onChangeText('19800'));
    expect(saveButton(renderer).props.disabled).toBe(false);
  });

  it('rejects an effective date before the tenancy\'s move-in date', () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', moveInDate: '2026-03-12' })] });
    const { renderer } = renderScreen();

    act(() => rentField(renderer).props.onChangeText('19800'));
    act(() => dateField(renderer).props.onChangeText('2026-01-01'));
    expect(saveButton(renderer).props.disabled).toBe(true);

    act(() => dateField(renderer).props.onChangeText('2026-04-01'));
    expect(saveButton(renderer).props.disabled).toBe(false);
  });

  it('appends the new revision to rentRevisions and goes back', async () => {
    installFakeFirestore({
      tenancies: [
        fakeTenancy({
          id: 't1',
          moveInDate: '2026-01-01',
          rentRevisions: [{ effectiveFrom: '2026-01-01', rentPaise: 1_800_000 }],
        }),
      ],
    });
    const { renderer, navigation } = renderScreen();

    act(() => rentField(renderer).props.onChangeText('19800'));
    act(() => dateField(renderer).props.onChangeText('2026-04-01'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(updateDoc).toHaveBeenCalledWith(expect.anything(), {
      rentRevisions: [
        { effectiveFrom: '2026-01-01', rentPaise: 1_800_000 },
        { effectiveFrom: '2026-04-01', rentPaise: 1_980_000 },
      ],
    });
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('shows an error and stays on the form when the write fails', async () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', moveInDate: '2026-01-01' })] });
    jest.mocked(updateDoc).mockRejectedValueOnce(new Error('offline'));
    const { renderer, navigation } = renderScreen();

    act(() => rentField(renderer).props.onChangeText('19800'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(allText(renderer)).toContain('offline');
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('shows a not-found message when the tenancy no longer exists', () => {
    installFakeFirestore({ tenancies: [] });
    const { renderer } = renderScreen('ghost');
    expect(allText(renderer)).toContain('This tenancy no longer exists.');
  });
});
