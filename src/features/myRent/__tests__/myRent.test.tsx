import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { setDoc } from '@react-native-firebase/firestore';
import { Timestamp } from '@react-native-firebase/firestore';
import { addMonthsToKey, periodKeyLabel, todayIST, toPeriodKey } from '@domain/dates';
import { Badge } from '@ui/components/Badge';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { TextField } from '@ui/components/TextField';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { TestProviders } from '../../testUtils/providers';
import { AddMyRentalScreen } from '../AddMyRentalScreen';
import { MyRentalsScreen } from '../MyRentalsScreen';
import { RecordMyRentPaymentScreen } from '../RecordMyRentPaymentScreen';

const THIS_MONTH = toPeriodKey(todayIST());
const LAST_MONTH = addMonthsToKey(THIS_MONTH, -1);

const rental = {
  id: 'r1',
  userId: 'owner1',
  landlordName: 'P Saraswathamma',
  address: '749, Sainagar road',
  rentPaise: 700_000,
  startDate: `${LAST_MONTH}-01`,
  dueDay: 5,
  createdAt: { toDate: () => new Date(), seconds: 0, nanoseconds: 0 } as unknown as Timestamp,
};

function render(el: React.ReactElement): ReactTestRenderer {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(<TestProviders>{el}</TestProviders>);
  });
  return r;
}
const texts = (r: ReactTestRenderer) =>
  r.root.findAllByType(ThemedText).map(t => [t.props.children].flat().join('')).join(' | ');
const button = (r: ReactTestRenderer, title: string) => r.root.findAllByType(ThemedButton).find(b => b.props.title === title)!;
const field = (r: ReactTestRenderer, label: string) =>
  r.root.findAllByType(TextField).find((f: ReactTestInstance) => f.props.label === label)!;

describe('Rent I pay', () => {
  it('lists rentals with the latest month status and total pending', () => {
    installFakeFirestore({
      myRentals: [rental],
      myRentPayments: [{ id: 'p1', userId: 'owner1', rentalId: 'r1', monthKey: LAST_MONTH, amountPaise: 700_000, paidOn: `${LAST_MONTH}-03`, method: 'upi' }],
    });
    const r = render(<MyRentalsScreen uid="owner1" navigation={{ navigate: jest.fn() }} />);
    expect(texts(r)).toContain('P Saraswathamma');
    expect(texts(r)).toContain('₹7,000 pending'); // this month unpaid
    expect(r.root.findAllByType(Badge).map(b => b.props.label)).toEqual(['Pending']);
  });

  it('shows an empty state and an add button with no rentals', () => {
    installFakeFirestore({ myRentals: [], myRentPayments: [] });
    const navigate = jest.fn();
    const r = render(<MyRentalsScreen uid="owner1" navigation={{ navigate }} />);
    expect(texts(r)).toContain('No rentals yet');
    act(() => button(r, '+ Add a rental').props.onPress());
    expect(navigate).toHaveBeenCalledWith('AddMyRental');
  });

  it('adds a rental owned by the signed-in user', async () => {
    installFakeFirestore({});
    const goBack = jest.fn();
    const r = render(<AddMyRentalScreen uid="owner1" navigation={{ goBack }} />);
    act(() => field(r, 'Landlord name').props.onChangeText('P Saraswathamma'));
    act(() => field(r, 'Address').props.onChangeText('749, Sainagar road'));
    act(() => field(r, 'Monthly rent (₹)').props.onChangeText('7000'));
    act(() => field(r, 'Landlord PAN (optional)').props.onChangeText('abcde1234f'));
    expect(button(r, 'Add rental').props.disabled).toBe(false);
    await act(async () => {
      await button(r, 'Add rental').props.onPress();
    });
    expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: 'owner1', landlordName: 'P Saraswathamma', rentPaise: 700_000, landlordPan: 'ABCDE1234F', dueDay: 5 }),
    );
    expect(goBack).toHaveBeenCalled();
  });

  it('rejects a malformed PAN', () => {
    installFakeFirestore({});
    const r = render(<AddMyRentalScreen uid="owner1" navigation={{ goBack: jest.fn() }} />);
    act(() => field(r, 'Landlord name').props.onChangeText('L'));
    act(() => field(r, 'Address').props.onChangeText('A'));
    act(() => field(r, 'Monthly rent (₹)').props.onChangeText('7000'));
    act(() => field(r, 'Landlord PAN (optional)').props.onChangeText('ABC'));
    expect(button(r, 'Add rental').props.disabled).toBe(true);
  });

  it('records a payment against the oldest unpaid month, defaulting to its rent', async () => {
    installFakeFirestore({ myRentals: [rental], myRentPayments: [] });
    const goBack = jest.fn();
    const r = render(<RecordMyRentPaymentScreen uid="owner1" rentalId="r1" navigation={{ goBack }} />);
    expect(texts(r)).toContain(periodKeyLabel(LAST_MONTH));
    expect(field(r, 'Amount paid (₹)').props.value).toBe('7000');
    await act(async () => {
      await button(r, 'Save payment').props.onPress();
    });
    expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: 'owner1', rentalId: 'r1', monthKey: LAST_MONTH, amountPaise: 700_000, method: 'upi' }),
    );
    expect(goBack).toHaveBeenCalled();
  });
});
