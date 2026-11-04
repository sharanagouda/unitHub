import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { getAuth } from '@react-native-firebase/auth';
import { onSnapshot, setDoc } from '@react-native-firebase/firestore';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakePayment, fakeRentPeriod, fakeTenancy } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { RecordPaymentScreen } from '../RecordPaymentScreen';

const fakeAuth = { currentUser: { uid: 'owner1' } as { uid: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

// Three periods, oldest first: Jan is already fully paid, Feb and Mar
// (the default fakeRentPeriod) are both pending ₹18,000 each.
const JAN = fakeRentPeriod({
  id: 't1_2026-01',
  key: '2026-01',
  from: '2026-01-01',
  to: '2026-01-31',
  dueDate: '2026-01-05',
});
const FEB = fakeRentPeriod({
  id: 't1_2026-02',
  key: '2026-02',
  from: '2026-02-01',
  to: '2026-02-28',
  dueDate: '2026-02-05',
});
const MAR = fakeRentPeriod(); // t1_2026-03, per fixtures.ts's default

const JAN_PAID = fakePayment({
  id: 'p-jan',
  paidOn: '2026-01-05',
  allocations: [{ rentPeriodId: 't1_2026-01', amountPaise: 1_800_000 }],
});

function renderScreen(tenancyId = 't1') {
  const navigation = { goBack: jest.fn() };
  const route = { params: { tenancyId } };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <RecordPaymentScreen route={route} navigation={navigation} />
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

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

describe('RecordPaymentScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'owner1' };
  });

  it('shows a loading state before any snapshot arrives', () => {
    jest.mocked(onSnapshot).mockImplementation(() => () => {});
    const { renderer } = renderScreen();
    expect(allText(renderer)).toContain('Loading tenancy');
  });

  it('shows how much is pending, across how many months', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [JAN, FEB, MAR],
      rentPayments: [JAN_PAID],
    });
    const { renderer } = renderScreen();
    expect(allText(renderer)).toContain('Pending: ₹36,000 across 2 months');
  });

  it('allocates oldest-first across pending months, skipping the one already paid', async () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [JAN, FEB, MAR],
      rentPayments: [JAN_PAID],
    });
    const { renderer, navigation } = renderScreen();

    // ₹27,000: fully covers Feb (₹18,000), then ₹9,000 into Mar.
    act(() => inputAt(renderer, 0).props.onChangeText('27000'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        ownerId: 'owner1',
        amountPaise: 2_700_000,
        allocations: [
          { rentPeriodId: 't1_2026-02', amountPaise: 1_800_000 },
          { rentPeriodId: 't1_2026-03', amountPaise: 900_000 },
        ],
      }),
    );
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('leaves an overpayment unallocated — it becomes credit, same as an existing overpayment on the ledger', async () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [JAN, FEB, MAR],
      rentPayments: [JAN_PAID],
    });
    const { renderer } = renderScreen();

    // ₹40,000 against ₹36,000 pending (Feb + Mar) — ₹4,000 left unallocated.
    act(() => inputAt(renderer, 0).props.onChangeText('40000'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    const [, data] = jest.mocked(setDoc).mock.calls[0] ?? [];
    const payment = data as { amountPaise: number; allocations: { amountPaise: number }[] };
    expect(payment.amountPaise).toBe(4_000_000);
    const allocatedTotal = payment.allocations.reduce((sum, a) => sum + a.amountPaise, 0);
    expect(allocatedTotal).toBe(3_600_000);
  });

  it('records a payment as pure credit when there is nothing pending', async () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [JAN],
      rentPayments: [JAN_PAID],
    });
    const { renderer } = renderScreen();
    expect(allText(renderer)).toContain('No pending months');

    act(() => inputAt(renderer, 0).props.onChangeText('5000'));
    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(setDoc).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ allocations: [] }));
  });

  it('disables "Save payment" until a positive amount is entered', () => {
    installFakeFirestore({ tenancies: [fakeTenancy()], rentPeriods: [MAR], rentPayments: [] });
    const { renderer } = renderScreen();
    expect(saveButton(renderer).props.disabled).toBe(true);
    act(() => inputAt(renderer, 0).props.onChangeText('1000'));
    expect(saveButton(renderer).props.disabled).toBe(false);
  });
});
