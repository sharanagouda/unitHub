import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { onSnapshot } from '@react-native-firebase/firestore';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { addMonthsToKey, firstOfMonth, todayIST, toPeriodKey } from '@domain/dates';
import type { TenantExpensesStackParamList } from '@navigation/types';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakePersonalExpense } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { PersonalExpenseListScreen } from '../PersonalExpenseListScreen';
import { mockDeviceOffline } from '../../testUtils/network';

type Props = NativeStackScreenProps<TenantExpensesStackParamList, 'ExpenseList'> & { uid: string };

const THIS_MONTH = toPeriodKey(todayIST());
const OLD_DATE = firstOfMonth(addMonthsToKey(THIS_MONTH, -6));

function renderExpenseList() {
  const navigation = { navigate: jest.fn() } as unknown as Props['navigation'];
  const route = { key: 'ExpenseList', name: 'ExpenseList' as const, params: undefined };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <PersonalExpenseListScreen navigation={navigation} route={route} uid="tenant1" />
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

function pressChip(renderer: ReactTestRenderer, label: string) {
  const chip = renderer.root.find(
    (node: ReactTestInstance) =>
      typeof node.props.onPress === 'function' && node.findAllByType(ThemedText).some(t => t.props.children === label),
  );
  act(() => {
    (chip.props as { onPress: () => void }).onPress();
  });
}

describe('PersonalExpenseListScreen', () => {
  it('shows a loading state before any snapshot arrives', () => {
    jest.mocked(onSnapshot).mockImplementation(() => () => {});
    const { renderer } = renderExpenseList();
    expect(allText(renderer)).toContain('Loading expenses');
  });

  it('shows an empty state with no expenses', () => {
    installFakeFirestore({ personalExpenses: [] });
    const { renderer } = renderExpenseList();
    expect(allText(renderer)).toContain('No expenses');
  });

  it('sums only this month’s expenses for the stat card, by default also hiding older ones from the list', () => {
    installFakeFirestore({
      personalExpenses: [
        fakePersonalExpense({ id: 'pe1', category: 'food', amountPaise: 100_000, date: `${THIS_MONTH}-05` }),
        fakePersonalExpense({ id: 'pe2', category: 'transport', amountPaise: 200_000, date: `${THIS_MONTH}-10` }),
        fakePersonalExpense({ id: 'pe3', category: 'food', amountPaise: 500_000, date: OLD_DATE }),
      ],
    });
    const { renderer } = renderExpenseList();
    const text = allText(renderer);
    expect(text).toContain('₹3,000');
    expect(text).not.toContain('₹8,000'); // would be the total if the old one leaked in
  });

  it('narrows the list to one category when its chip is selected', () => {
    installFakeFirestore({
      personalExpenses: [
        fakePersonalExpense({ id: 'pe1', category: 'food', note: 'Groceries', date: `${THIS_MONTH}-05` }),
        fakePersonalExpense({ id: 'pe2', category: 'transport', note: 'Auto fare', date: `${THIS_MONTH}-10` }),
      ],
    });
    const { renderer } = renderExpenseList();
    expect(allText(renderer)).toContain('Auto fare');

    pressChip(renderer, 'Food');
    const text = allText(renderer);
    expect(text).toContain('Groceries');
    expect(text).not.toContain('Auto fare');
  });

  it('reveals an older expense only once the range widens to "All time", and the stat card follows along', () => {
    installFakeFirestore({
      personalExpenses: [fakePersonalExpense({ id: 'pe1', note: 'Old grocery run', amountPaise: 500_000, date: OLD_DATE })],
    });
    const { renderer } = renderExpenseList();
    expect(allText(renderer)).not.toContain('Old grocery run');
    expect(allText(renderer)).toContain('This month spent');

    pressChip(renderer, 'All time');
    const text = allText(renderer);
    expect(text).toContain('Old grocery run');
    expect(text).toContain('All time spent');
    expect(text).toContain('₹5,000'); // the stat card now includes the old one too
  });

  it('navigates to AddExpense when the "Add expense" quick action is pressed', () => {
    installFakeFirestore({ personalExpenses: [] });
    const { renderer, navigation } = renderExpenseList();
    const tile = renderer.root.find(
      (node: ReactTestInstance) =>
        typeof node.props.onPress === 'function' &&
        node.findAllByType(ThemedText).some(t => t.props.children === 'Add expense'),
    );
    act(() => {
      (tile.props as { onPress: () => void }).onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('AddExpense');
  });

  it('flags cached data as offline', () => {
    jest.useFakeTimers();
    mockDeviceOffline();
    installFakeFirestore({ personalExpenses: [] }, { fromCache: true });
    const { renderer } = renderExpenseList();
    act(() => jest.advanceTimersByTime(500)); // past OfflineBanner's show-delay
    expect(allText(renderer)).toContain("You're offline");
    jest.useRealTimers();
  });
});
