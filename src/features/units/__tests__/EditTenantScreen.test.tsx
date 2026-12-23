import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { updateDoc, writeBatch } from '@react-native-firebase/firestore';
import { DateField } from '@ui/components/DateField';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakePayment, fakeRentPeriod, fakeTenancy } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { EditTenantScreen } from '../EditTenantScreen';

function renderScreen(tenancyId = 't1') {
  const navigation = { goBack: jest.fn(), setOptions: jest.fn() };
  const route = { params: { tenancyId } };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <EditTenantScreen route={route} navigation={navigation} />
      </TestProviders>,
    );
  });
  return { renderer, navigation };
}

function fieldLabeled(renderer: ReactTestRenderer, label: string) {
  const field = renderer.root.findAllByType(TextField).find(f => f.props.label === label);
  if (!field) throw new Error(`No TextField labeled "${label}"`);
  return field;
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

describe('EditTenantScreen', () => {
  it('prefills every field from the tenancy', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul', tenantPhone: '+919876543210', dueDay: 5, depositPaise: 6_000_00 })],
    });
    const { renderer } = renderScreen();

    expect(fieldLabeled(renderer, 'Tenant name').props.value).toBe('Rahul');
    expect(fieldLabeled(renderer, 'Phone number').props.value).toBe('9876543210');
    expect(fieldLabeled(renderer, 'Rent due day of month').props.value).toBe('5');
    expect(fieldLabeled(renderer, 'Security deposit (₹)').props.value).toBe('6000');
  });

  it('disables "Save changes" until the phone number is a full 10 digits', () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1' })] });
    const { renderer } = renderScreen();
    expect(saveButton(renderer).props.disabled).toBe(false);

    act(() => fieldLabeled(renderer, 'Phone number').props.onChangeText('98765'));
    expect(saveButton(renderer).props.disabled).toBe(true);
  });

  it('saves the trimmed name, full phone, due day and deposit, then goes back', async () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1' })] });
    const { renderer, navigation } = renderScreen();

    act(() => fieldLabeled(renderer, 'Tenant name').props.onChangeText('  Rahul Sharma  '));
    act(() => fieldLabeled(renderer, 'Phone number').props.onChangeText('9000011111'));
    act(() => fieldLabeled(renderer, 'Rent due day of month').props.onChangeText('10'));
    act(() => fieldLabeled(renderer, 'Security deposit (₹)').props.onChangeText('7500'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(updateDoc).toHaveBeenCalledWith(expect.anything(), {
      tenantName: 'Rahul Sharma',
      tenantPhone: '+919000011111',
      dueDay: 10,
      depositPaise: 750000,
      agreementEndDate: null,
    });
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('never touches rent — rent changes go through the revision flow instead', async () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1' })] });
    const { renderer } = renderScreen();

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    const call = jest.mocked(updateDoc).mock.calls[0];
    expect(call?.[1]).not.toHaveProperty('rentRevisions');
  });

  it('shows an error and stays on the form when the write fails', async () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1' })] });
    jest.mocked(updateDoc).mockRejectedValueOnce(new Error('offline'));
    const { renderer, navigation } = renderScreen();

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(allText(renderer)).toContain('offline');
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  describe('correcting the move-in date', () => {
    const moveInField = (renderer: ReactTestRenderer) => {
      const f = renderer.root.findAllByType(DateField).find(x => x.props.label === 'Move-in date');
      if (!f) throw new Error('No move-in field');
      return f;
    };

    it('moves the date, removes the unpaid month before it and redoes rent, in one batch with the other fields', async () => {
      installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1' })], rentPeriods: [fakeRentPeriod()], rentPayments: [] });
      const { renderer, navigation } = renderScreen();
      expect(moveInField(renderer).props.value).toBe('2026-03-12');

      act(() => moveInField(renderer).props.onChangeText('2026-04-10'));
      expect(allText(renderer)).toContain('unpaid months before the new date are removed');
      await act(async () => {
        await saveButton(renderer).props.onPress();
      });

      const batch = jest.mocked(writeBatch).mock.results.at(-1)?.value as {
        update: jest.Mock;
        delete: jest.Mock;
        commit: jest.Mock;
      };
      expect(batch.commit).toHaveBeenCalled();
      expect(batch.delete).toHaveBeenCalledTimes(1); // March, now before move-in
      expect(batch.update).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          tenantName: 'Rahul',
          moveInDate: '2026-04-10',
          rentRevisions: [{ effectiveFrom: '2026-04-10', rentPaise: 1_800_000 }],
        }),
      );
      expect(updateDoc).not.toHaveBeenCalled();
      expect(navigation.goBack).toHaveBeenCalled();
    });

    it('refuses when a month that would go is already paid', async () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [fakePayment()],
      });
      const { renderer, navigation } = renderScreen();
      act(() => moveInField(renderer).props.onChangeText('2026-04-10'));
      await act(async () => {
        await saveButton(renderer).props.onPress();
      });
      expect(allText(renderer)).toContain('March 2026 already has a payment');
      expect(navigation.goBack).not.toHaveBeenCalled();
    });
  });

  it('shows a not-found message when the tenancy no longer exists', () => {
    installFakeFirestore({ tenancies: [] });
    const { renderer } = renderScreen('ghost');
    expect(allText(renderer)).toContain('This tenancy no longer exists.');
  });
});
