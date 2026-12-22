import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { getAuth } from '@react-native-firebase/auth';
import { onSnapshot, writeBatch } from '@react-native-firebase/firestore';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeFloor, fakeUnit } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { AddTenantScreen } from '../AddTenantScreen';

// Same pattern LedgerScreen.test.tsx uses: authInstance() caches the first
// getAuth() result, so this must be set before any render calls it.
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

function renderScreen(unitId = 'unit1', forceEnded = false) {
  const navigation = { goBack: jest.fn(), setOptions: jest.fn() };
  const route = { params: { unitId, ...(forceEnded ? { forceEnded } : {}) } };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <AddTenantScreen route={route} navigation={navigation} />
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

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

function saveButton(renderer: ReactTestRenderer): ReactTestInstance {
  const button = renderer.root.findAllByType(ThemedButton)[0];
  if (!button) throw new Error('Save button not found');
  return button;
}

/** DateField takes raw typed digits (DDMMYYYY), not the stored ISO string —
 *  this simulates typing the date "all at once", same as every other field
 *  these tests already fill in with one onChangeText call. */
function typeDate(renderer: ReactTestRenderer, index: number, isoDate: string) {
  const [y, m, d] = isoDate.split('-');
  act(() => inputAt(renderer, index).props.onChangeText(`${d}${m}${y}`));
}

// Inputs in render order: tenant name, phone digits, move-in date,
// move-out date, unit type, due day, rent, deposit.
const UNIT_TYPE = 4;
const DUE_DAY = 5;
const RENT = 6;
const DEPOSIT = 7;

describe('AddTenantScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'owner1' };
  });

  it('disables "Save tenant" until the required fields are valid', () => {
    const { renderer } = renderScreen();
    expect(saveButton(renderer).props.disabled).toBe(true);
  });

  it('creates a tenancy linked to the unit it was opened from, and navigates back', async () => {
    const batch = fakeBatch();
    jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
    const { renderer, navigation } = renderScreen('unit-101');

    act(() => inputAt(renderer, 0).props.onChangeText('Meena Rao'));
    act(() => inputAt(renderer, 1).props.onChangeText('9876543210'));
    typeDate(renderer, 2, '2026-10-01');
    act(() => inputAt(renderer, DUE_DAY).props.onChangeText('5'));
    act(() => inputAt(renderer, RENT).props.onChangeText('18000'));
    act(() => inputAt(renderer, DEPOSIT).props.onChangeText('54000'));

    expect(saveButton(renderer).props.disabled).toBe(false);

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(batch.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        ownerId: 'owner1',
        unitId: 'unit-101',
        tenantUserId: null,
        tenantName: 'Meena Rao',
        tenantPhone: '+919876543210',
        moveInDate: '2026-10-01',
        moveOutDate: null,
        status: 'active',
        dueDay: 5,
        rentRevisions: [{ effectiveFrom: '2026-10-01', rentPaise: 1_800_000 }],
        depositPaise: 5_400_000,
        cycle: 'calendar-month',
        proration: 'full-month',
        accessExpiresAt: null,
      }),
    );
    expect(batch.update).not.toHaveBeenCalled(); // no unit type entered
    expect(batch.commit).toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('shows an error and stays on the form when the write fails', async () => {
    const batch = fakeBatch();
    batch.commit.mockRejectedValueOnce(new Error('offline'));
    jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
    const { renderer, navigation } = renderScreen();

    act(() => inputAt(renderer, 0).props.onChangeText('Meena Rao'));
    act(() => inputAt(renderer, 1).props.onChangeText('9876543210'));
    typeDate(renderer, 2, '2026-10-01');
    act(() => inputAt(renderer, DUE_DAY).props.onChangeText('5'));
    act(() => inputAt(renderer, RENT).props.onChangeText('18000'));
    act(() => inputAt(renderer, DEPOSIT).props.onChangeText('54000'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  describe('unit context line', () => {
    it('shows the unit label and type once the unit doc loads', () => {
      installFakeFirestore({ units: [fakeUnit({ id: 'unit-101', label: '101', bhkType: '2 BHK' })] });
      const { renderer } = renderScreen('unit-101');
      expect(allText(renderer)).toContain('Unit 101 · 2 BHK');
    });

    it('shows just the label when the unit has no type set', () => {
      installFakeFirestore({ units: [fakeUnit({ id: 'unit-101', label: '101' })] });
      const { renderer } = renderScreen('unit-101');
      const text = allText(renderer);
      expect(text).toContain('Unit 101');
      expect(text).not.toContain('Unit 101 ·');
    });

    it('shows nothing at all before the unit doc has loaded', () => {
      jest.mocked(onSnapshot).mockImplementation(() => () => {});
      const { renderer } = renderScreen('unit-101');
      // Not a check for the substring "Unit " — the "Unit type (optional)"
      // field label always contains that too; check for the specific
      // context line's wording instead.
      expect(allText(renderer)).not.toContain('Unit 101');
    });

    it('prefixes the floor label once the unit has one, so it\'s clear which floor this is', () => {
      // A distinct unit id on purpose — the later "unit type" describe block
      // has a test that renders 'unit-101' with no installFakeFirestore call
      // of its own, implicitly relying on whatever the onSnapshot mock was
      // last left resolving (a known fragility of this mock, not something
      // to fix here) — reusing 'unit-101' here would leave that unit
      // pre-seeded with a bhkType, silently breaking that later test's own
      // "value changed" assumption.
      installFakeFirestore({
        units: [fakeUnit({ id: 'unit-with-floor', label: '101', bhkType: '2 BHK', floorId: 'floor1' })],
        floors: [fakeFloor({ id: 'floor1', label: 'Ground Floor' })],
      });
      const { renderer } = renderScreen('unit-with-floor');
      expect(allText(renderer)).toContain('Ground Floor · Unit 101 · 2 BHK');
    });
  });

  describe('unit type', () => {
    it('saves a unit type entered here onto the unit doc, in the same batch', async () => {
      const batch = fakeBatch();
      jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
      const { renderer } = renderScreen('unit-101');

      act(() => inputAt(renderer, 0).props.onChangeText('Meena Rao'));
      act(() => inputAt(renderer, 1).props.onChangeText('9876543210'));
      typeDate(renderer, 2, '2026-10-01');
      act(() => inputAt(renderer, UNIT_TYPE).props.onChangeText('2 BHK'));
      act(() => inputAt(renderer, DUE_DAY).props.onChangeText('5'));
      act(() => inputAt(renderer, RENT).props.onChangeText('18000'));
      act(() => inputAt(renderer, DEPOSIT).props.onChangeText('54000'));

      await act(async () => {
        await saveButton(renderer).props.onPress();
      });

      expect(batch.update).toHaveBeenCalledWith(expect.anything(), { bhkType: '2 BHK' });
      expect(batch.commit).toHaveBeenCalled();
    });

    it('prefills the unit type field from the unit’s existing bhkType', () => {
      installFakeFirestore({ units: [fakeUnit({ id: 'unit-101', bhkType: '3 BHK' })] });
      const { renderer } = renderScreen('unit-101');
      expect(inputAt(renderer, UNIT_TYPE).props.value).toBe('3 BHK');
    });

    it('never clears an existing unit type when the field is left as-is', async () => {
      installFakeFirestore({ units: [fakeUnit({ id: 'unit-101', bhkType: '3 BHK' })] });
      const batch = fakeBatch();
      jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
      const { renderer } = renderScreen('unit-101');

      act(() => inputAt(renderer, 0).props.onChangeText('Meena Rao'));
      act(() => inputAt(renderer, 1).props.onChangeText('9876543210'));
      typeDate(renderer, 2, '2026-10-01');
      act(() => inputAt(renderer, DUE_DAY).props.onChangeText('5'));
      act(() => inputAt(renderer, RENT).props.onChangeText('18000'));
      act(() => inputAt(renderer, DEPOSIT).props.onChangeText('54000'));

      await act(async () => {
        await saveButton(renderer).props.onPress();
      });

      expect(batch.update).not.toHaveBeenCalled();
    });
  });

  describe('backfilling a past tenant', () => {
    it('creates an already-ended tenancy when a move-out date is filled in on a vacant unit', async () => {
      const batch = fakeBatch();
      jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
      const { renderer, navigation } = renderScreen('unit-101');

      act(() => inputAt(renderer, 0).props.onChangeText('Meena Rao'));
      act(() => inputAt(renderer, 1).props.onChangeText('9876543210'));
      typeDate(renderer, 2, '2026-01-01');
      typeDate(renderer, 3, '2026-06-30');
      act(() => inputAt(renderer, DUE_DAY).props.onChangeText('5'));
      act(() => inputAt(renderer, RENT).props.onChangeText('18000'));
      act(() => inputAt(renderer, DEPOSIT).props.onChangeText('54000'));

      expect(saveButton(renderer).props.disabled).toBe(false);

      await act(async () => {
        await saveButton(renderer).props.onPress();
      });

      expect(batch.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          moveInDate: '2026-01-01',
          moveOutDate: '2026-06-30',
          status: 'ended',
          accessExpiresAt: expect.anything(),
        }),
      );
      expect(navigation.goBack).toHaveBeenCalled();
    });

    it('disables submit on a move-out date before the move-in date', () => {
      const { renderer } = renderScreen('unit-101');

      act(() => inputAt(renderer, 0).props.onChangeText('Meena Rao'));
      act(() => inputAt(renderer, 1).props.onChangeText('9876543210'));
      typeDate(renderer, 2, '2026-06-01');
      typeDate(renderer, 3, '2026-01-01');
      act(() => inputAt(renderer, DUE_DAY).props.onChangeText('5'));
      act(() => inputAt(renderer, RENT).props.onChangeText('18000'));
      act(() => inputAt(renderer, DEPOSIT).props.onChangeText('54000'));

      expect(saveButton(renderer).props.disabled).toBe(true);
    });

    it('requires a move-out date and sets the nav title to "Add past tenant" when forceEnded (reached from an occupied unit)', () => {
      const { renderer, navigation } = renderScreen('unit-101', true);

      expect(navigation.setOptions).toHaveBeenCalledWith({ title: 'Add past tenant' });

      act(() => inputAt(renderer, 0).props.onChangeText('Meena Rao'));
      act(() => inputAt(renderer, 1).props.onChangeText('9876543210'));
      typeDate(renderer, 2, '2026-01-01');
      act(() => inputAt(renderer, DUE_DAY).props.onChangeText('5'));
      act(() => inputAt(renderer, RENT).props.onChangeText('18000'));
      act(() => inputAt(renderer, DEPOSIT).props.onChangeText('54000'));

      // Everything else valid, but no move-out date yet — still blocked.
      expect(saveButton(renderer).props.disabled).toBe(true);

      typeDate(renderer, 3, '2026-06-30');
      expect(saveButton(renderer).props.disabled).toBe(false);
    });
  });

  describe('monthly charges', () => {
    function fillRequired(renderer: ReactTestRenderer) {
      act(() => inputAt(renderer, 0).props.onChangeText('Meena Rao'));
      act(() => inputAt(renderer, 1).props.onChangeText('9876543210'));
      typeDate(renderer, 2, '2026-10-12');
      act(() => inputAt(renderer, DUE_DAY).props.onChangeText('5'));
      act(() => inputAt(renderer, RENT).props.onChangeText('8000'));
      act(() => inputAt(renderer, DEPOSIT).props.onChangeText('16000'));
    }

    function pressText(renderer: ReactTestRenderer, text: string) {
      const node = renderer.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === text),
      );
      act(() => (node.props as { onPress: () => void }).onPress());
    }

    function chargeAmount(renderer: ReactTestRenderer) {
      return renderer.root.findAll((n: ReactTestInstance) => n.props.label === '₹ / month' && n.props.onChangeText)[0]!;
    }

    it('saves an agreed maintenance charge from the move-in month', async () => {
      const batch = fakeBatch();
      jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
      const { renderer } = renderScreen('unit-101');
      fillRequired(renderer);
      pressText(renderer, 'Maintenance');
      expect(saveButton(renderer).props.disabled).toBe(true); // amount still empty
      act(() => chargeAmount(renderer).props.onChangeText('500'));
      expect(saveButton(renderer).props.disabled).toBe(false);

      await act(async () => {
        await saveButton(renderer).props.onPress();
      });
      expect(batch.set).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          charges: [{ id: expect.any(String), label: 'Maintenance', amountPaise: 50_000, fromKey: '2026-10' }],
        }),
      );
    });

    it('saves no charges field when none were added (e.g. water in the rent)', async () => {
      const batch = fakeBatch();
      jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
      const { renderer } = renderScreen('unit-101');
      fillRequired(renderer);
      await act(async () => {
        await saveButton(renderer).props.onPress();
      });
      expect(batch.set.mock.calls[0]?.[1]).not.toHaveProperty('charges');
    });
  });
});
