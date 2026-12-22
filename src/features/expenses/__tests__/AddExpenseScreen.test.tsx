import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { Switch, TextInput } from 'react-native';
import { getAuth } from '@react-native-firebase/auth';
import { setDoc, writeBatch } from '@react-native-firebase/firestore';
import { todayIST } from '@domain/dates';
import { collectingPeriodKey } from '@domain/rent/collection';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeProperty, fakeRentPeriod, fakeTenancy, fakeUnit } from '../../testUtils/fixtures';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../testUtils/providers';
import { AddExpenseScreen } from '../AddExpenseScreen';

// Same pattern AddTenantScreen.test.tsx uses: authInstance() caches the
// first getAuth() result, so this must be set before any render calls it.
const fakeAuth = { currentUser: { uid: 'owner1' } as { uid: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

function renderScreen() {
  const navigation = { goBack: jest.fn() };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <AddExpenseScreen navigation={navigation} />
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

describe('AddExpenseScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'owner1' };
  });

  it('disables "Save expense" until an amount is entered', () => {
    const { renderer } = renderScreen();
    expect(saveButton(renderer).props.disabled).toBe(true);
  });

  it('creates an expense with the selected category and navigates back on a valid submit', async () => {
    const { renderer, navigation } = renderScreen();

    pressChip(renderer, 'Utilities');
    // Inputs in render order: amount, date, note.
    act(() => inputAt(renderer, 0).props.onChangeText('2000'));
    act(() => inputAt(renderer, 2).props.onChangeText('Electricity bill'));

    expect(saveButton(renderer).props.disabled).toBe(false);

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        ownerId: 'owner1',
        category: 'utilities',
        amountPaise: 200_000,
        note: 'Electricity bill',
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

  describe('split with tenants', () => {
    // The month being collected under the default setting (after the month).
    const MONTH = collectingPeriodKey(todayIST());

    function setup() {
      installFakeFirestore({
        users: [{ id: 'owner1', roles: ['owner'] }],
        properties: [fakeProperty({ id: 'prop1' })],
        units: [
          fakeUnit({ id: 'u1', propertyId: 'prop1', label: 'G-01' }),
          fakeUnit({ id: 'u2', propertyId: 'prop1', label: 'G-02' }),
        ],
        tenancies: [
          fakeTenancy({ id: 't1', unitId: 'u1', tenantName: 'Rahul' }),
          fakeTenancy({ id: 't2', unitId: 'u2', tenantName: 'Priya', tenantUserId: null }),
          fakeTenancy({ id: 't3', unitId: 'u2', tenantName: 'Old', status: 'ended', moveOutDate: '2026-04-30' }),
        ],
        // t1's month was already written (with a charge on it); t2's wasn't.
        rentPeriods: [
          fakeRentPeriod({
            id: `t1_${MONTH}`,
            tenancyId: 't1',
            key: MONTH,
            lineItems: [{ label: 'Water', amountPaise: 20_000 }],
            expectedPaise: 1_820_000,
          }),
        ],
      });
    }

    function turnOnSplit(renderer: ReactTestRenderer) {
      act(() => renderer.root.findByType(Switch).props.onValueChange(true));
    }

    it('lists the active tenants with their shares', () => {
      setup();
      const { renderer } = renderScreen();
      act(() => inputAt(renderer, 0).props.onChangeText('1000.01'));
      turnOnSplit(renderer);
      const text = renderer.root
        .findAllByType(ThemedText)
        .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
        .join(' | ');
      expect(text).toContain('Rahul · Unit G-01 | ₹500.01');
      expect(text).toContain('Priya · Unit G-02 | ₹500');
      expect(text).not.toContain('Old');
      expect(text).toContain('₹500.01 or ₹500 each · 2 tenants');
    });

    it('saves the expense and each share on the tenants\' rent in one batch', async () => {
      setup();
      const { renderer, navigation } = renderScreen();
      act(() => inputAt(renderer, 0).props.onChangeText('1000.01'));
      act(() => inputAt(renderer, 2).props.onChangeText('Tanker cleaning'));
      turnOnSplit(renderer);
      await act(async () => {
        await saveButton(renderer).props.onPress();
      });

      expect(setDoc).not.toHaveBeenCalled();
      const batch = jest.mocked(writeBatch).mock.results.at(-1)?.value as {
        set: jest.Mock;
        update: jest.Mock;
        commit: jest.Mock;
      };
      expect(batch.commit).toHaveBeenCalled();
      // The expense, recorded in full with its split.
      expect(batch.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          amountPaise: 100_001,
          note: 'Tanker cleaning',
          split: {
            monthKey: MONTH,
            shares: [
              { tenancyId: 't1', amountPaise: 50_001 },
              { tenancyId: 't2', amountPaise: 50_000 },
            ],
          },
        }),
      );
      // t1's existing period keeps its water charge and gains the share.
      expect(batch.update).toHaveBeenCalledWith(expect.anything(), {
        lineItems: [
          { label: 'Water', amountPaise: 20_000 },
          { label: 'Tanker cleaning', amountPaise: 50_001, expenseId: expect.any(String) },
        ],
        expectedPaise: 1_870_001,
      });
      // t2's period is created with the share already on it.
      expect(batch.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          id: `t2_${MONTH}`,
          ownerId: 'owner1',
          tenantUserId: null,
          lineItems: [{ label: 'Tanker cleaning', amountPaise: 50_000, expenseId: expect.any(String) }],
          expectedPaise: 1_850_000,
        }),
      );
      expect(navigation.goBack).toHaveBeenCalled();
    });

    it('needs at least one tenant ticked', () => {
      setup();
      const { renderer } = renderScreen();
      act(() => inputAt(renderer, 0).props.onChangeText('1000'));
      turnOnSplit(renderer);
      for (const name of ['Rahul · Unit G-01', 'Priya · Unit G-02']) {
        const row = renderer.root.find(
          (n: ReactTestInstance) => n.props.accessibilityLabel === name && typeof n.props.onPress === 'function',
        );
        act(() => (row.props as { onPress: () => void }).onPress());
      }
      expect(saveButton(renderer).props.disabled).toBe(true);
    });
  });
});
