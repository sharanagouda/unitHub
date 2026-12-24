import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { TenantExpensesStackParamList } from '@navigation/types';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { TestProviders } from '../../testUtils/providers';
import { TenantExpensesScreen } from '../TenantExpensesScreen';

type Props = NativeStackScreenProps<TenantExpensesStackParamList, 'ExpenseList'> & { uid: string };

it('holds Expenses and Notes side by side, like the owner’s Expenses | Issues', () => {
  installFakeFirestore({
    personalExpenses: [],
    notes: [{ id: 'n1', userId: 'tenant1', text: 'Gas booked', items: [], pinned: false, createdAt: null, updatedAt: null }],
  });
  const navigation = { navigate: jest.fn() } as unknown as Props['navigation'];
  const route = { key: 'ExpenseList', name: 'ExpenseList' as const, params: { section: 'notes' as const } };
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <TenantExpensesScreen navigation={navigation} route={route} uid="tenant1" />
      </TestProviders>,
    );
  });
  const tabs = r.root.findAll(n => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function');
  expect(tabs.map(tab => tab.findByType(ThemedText).props.children)).toEqual(['Expenses', 'Notes']);
  expect(r.root.findAllByType(ThemedText).map(t => t.props.children)).toContain('Gas booked');

  act(() => r.root.findAllByType(ThemedButton).find(b => b.props.title === '+ New note')!.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('EditNote', {});
});
