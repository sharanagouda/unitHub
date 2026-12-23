import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { onSnapshot } from '@react-native-firebase/firestore';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { addMonthsToKey, firstOfMonth, todayIST, toPeriodKey } from '@domain/dates';
import type { OwnerExpensesStackParamList } from '@navigation/types';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeExpense, fakeRepair } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { ExpenseListScreen } from '../ExpenseListScreen';
import { mockDeviceOffline } from '../../testUtils/network';

type Props = NativeStackScreenProps<OwnerExpensesStackParamList, 'ExpenseList'>;

const THIS_MONTH = toPeriodKey(todayIST());
const OLD_DATE = firstOfMonth(addMonthsToKey(THIS_MONTH, -6));

function renderExpenseList() {
  const navigation = { navigate: jest.fn() } as unknown as Props['navigation'];
  const route = { key: 'ExpenseList', name: 'ExpenseList' as const, params: undefined };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <ExpenseListScreen navigation={navigation} route={route} uid="owner1" />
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

describe('ExpenseListScreen — Issues', () => {
  it('switches to Issues: open ones first, completed ones kept with what the owner spent', () => {
    installFakeFirestore({
      expenses: [],
      repairs: [
        fakeRepair({ id: 'r1', ownerId: 'owner1', title: 'Leaking tap', status: 'open' }),
        fakeRepair({ id: 'r2', ownerId: 'owner1', title: 'Broken fan', status: 'completed', costPaise: 120_000 }),
      ],
      units: [],
    });
    const { renderer, navigation } = renderExpenseList();
    pressChip(renderer, 'Issues');
    expect(allText(renderer)).toContain('Leaking tap');
    pressChip(renderer, 'Completed (1)');
    expect(allText(renderer)).toContain('Broken fan');
    expect(allText(renderer)).toContain('You spent on repairs');
    expect(allText(renderer)).toContain('₹1,200');
    pressChip(renderer, 'Broken fan');
    expect(navigation.navigate).toHaveBeenCalledWith('RepairDetail', { repairId: 'r2' });
  });
});

describe('ExpenseListScreen — swipe tabs', () => {
  it('a swipe to page 1 selects the Issues tab; pressing Expenses goes back', () => {
    installFakeFirestore({ expenses: [], repairs: [], units: [] });
    const { renderer } = renderExpenseList();
    const selected = () =>
      renderer.root
        .findAll((n: ReactTestInstance) => n.props.accessibilityRole === 'tab' && n.props.accessibilityState?.selected)
        .map(n => n.findAllByType(ThemedText)[0]?.props.children);
    expect(selected()).toContain('Expenses');
    const pager = renderer.root.find((n: ReactTestInstance) => typeof n.props.onPageSelected === 'function');
    act(() => {
      (pager.props as { onPageSelected: (e: unknown) => void }).onPageSelected({ nativeEvent: { position: 1 } });
    });
    expect(selected()).toContain('Issues');
    expect(selected()).not.toContain('Expenses');
    pressChip(renderer, 'Expenses');
    expect(selected()).toContain('Expenses');
  });
});

describe('ExpenseListScreen', () => {
  it('shows a loading state before any snapshot arrives', () => {
    jest.mocked(onSnapshot).mockImplementation(() => () => {});
    const { renderer } = renderExpenseList();
    expect(allText(renderer)).toContain('Loading expenses');
  });

  it('shows an empty state with no expenses', () => {
    installFakeFirestore({ expenses: [] });
    const { renderer } = renderExpenseList();
    expect(allText(renderer)).toContain('No expenses');
  });

  it('sums only this month’s expenses for the stat card, by default also hiding older ones from the list', () => {
    installFakeFirestore({
      expenses: [
        fakeExpense({ id: 'e1', category: 'repairs', amountPaise: 100_000, date: `${THIS_MONTH}-05` }),
        fakeExpense({ id: 'e2', category: 'utilities', amountPaise: 200_000, date: `${THIS_MONTH}-10` }),
        fakeExpense({ id: 'e3', category: 'repairs', amountPaise: 500_000, date: OLD_DATE }),
      ],
    });
    const { renderer } = renderExpenseList();
    const text = allText(renderer);
    expect(text).toContain('₹3,000');
    expect(text).not.toContain('₹8,000'); // would be the total if the old one leaked in
  });

  it('the stat card follows the range filter — switching to "All time" shows the true all-time total', () => {
    installFakeFirestore({
      expenses: [
        fakeExpense({ id: 'e1', category: 'repairs', amountPaise: 100_000, date: `${THIS_MONTH}-05` }),
        fakeExpense({ id: 'e2', category: 'utilities', amountPaise: 200_000, date: `${THIS_MONTH}-10` }),
        fakeExpense({ id: 'e3', category: 'repairs', amountPaise: 500_000, date: OLD_DATE }),
      ],
    });
    const { renderer } = renderExpenseList();
    expect(allText(renderer)).toContain('This month spent');

    pressChip(renderer, 'All time');
    const text = allText(renderer);
    expect(text).toContain('All time spent');
    expect(text).toContain('₹8,000'); // now includes the old one too
  });

  it('narrows the list to one category when its chip is selected', () => {
    installFakeFirestore({
      expenses: [
        fakeExpense({ id: 'e1', category: 'repairs', note: 'Tap leak', date: `${THIS_MONTH}-05` }),
        fakeExpense({ id: 'e2', category: 'utilities', note: 'Electricity', date: `${THIS_MONTH}-10` }),
      ],
    });
    const { renderer } = renderExpenseList();
    expect(allText(renderer)).toContain('Electricity');

    pressChip(renderer, 'Repairs');
    const text = allText(renderer);
    expect(text).toContain('Tap leak');
    expect(text).not.toContain('Electricity');
  });

  it('reveals an older expense only once the range widens to "All time"', () => {
    installFakeFirestore({
      expenses: [fakeExpense({ id: 'e1', note: 'Old plumbing job', date: OLD_DATE })],
    });
    const { renderer } = renderExpenseList();
    expect(allText(renderer)).not.toContain('Old plumbing job');

    pressChip(renderer, 'All time');
    expect(allText(renderer)).toContain('Old plumbing job');
  });

  it('navigates to AddExpense when the "Add expense" quick action is pressed', () => {
    installFakeFirestore({ expenses: [] });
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
    installFakeFirestore({ expenses: [] }, { fromCache: true });
    const { renderer } = renderExpenseList();
    act(() => jest.advanceTimersByTime(500)); // past OfflineBanner's show-delay
    expect(allText(renderer)).toContain("You're offline");
    jest.useRealTimers();
  });
});
