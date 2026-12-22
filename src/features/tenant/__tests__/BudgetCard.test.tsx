import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { updateDoc } from '@react-native-firebase/firestore';
import { calendarDate, periodKey } from '@domain/dates';
import { paise } from '@domain/money';
import { TextField } from '@ui/components/TextField';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { TestProviders } from '../../testUtils/providers';
import { BudgetCard } from '../BudgetCard';

const NOW = periodKey('2026-12');
const expense = (date: string, rupees: number) => ({ date: calendarDate(date), amountPaise: paise(rupees * 100) });

function renderCard(expenses = [expense('2026-12-03', 4_000)]) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <BudgetCard uid="tenant1" expenses={expenses} currentKey={NOW} />
      </TestProviders>,
    );
  });
  return renderer;
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

function press(renderer: ReactTestRenderer, text: string) {
  const node = renderer.root.find(
    (n: ReactTestInstance) =>
      typeof n.props.onPress === 'function' &&
      !n.props.disabled &&
      n.findAllByType(ThemedText).some(t => t.props.children === text),
  );
  act(() => {
    (node.props as { onPress: () => void }).onPress();
  });
}

describe('BudgetCard', () => {
  beforeEach(() => jest.mocked(updateDoc).mockClear().mockResolvedValue(undefined));

  it('invites setting a budget when there is none', () => {
    installFakeFirestore({ users: [{ id: 'tenant1', roles: ['tenant'] }] });
    expect(allText(renderCard())).toContain('Set a monthly budget');
  });

  it('saves a budget from this month on', () => {
    installFakeFirestore({ users: [{ id: 'tenant1', roles: ['tenant'] }] });
    const renderer = renderCard();
    press(renderer, 'Set budget');
    act(() => renderer.root.findByType(TextField).props.onChangeText('15000'));
    press(renderer, 'Save');
    expect(updateDoc).toHaveBeenCalledWith(expect.anything(), {
      budgetRevisions: [{ fromKey: '2026-12', amountPaise: 1_500_000 }],
    });
  });

  it('shows what is left this month and the streak of months within budget', () => {
    installFakeFirestore({
      users: [{ id: 'tenant1', roles: ['tenant'], budgetRevisions: [{ fromKey: '2026-08', amountPaise: 1_000_000 }] }],
    });
    const text = allText(
      renderCard([
        expense('2026-08-10', 12_000), // over
        expense('2026-09-10', 9_000),
        expense('2026-10-10', 9_500),
        expense('2026-11-10', 10_000),
        expense('2026-12-03', 4_000),
      ]),
    );
    expect(text).toContain('December 2026 budget');
    expect(text).toContain('₹6,000 left');
    expect(text).toContain('🔥 3 months in a row within budget');
  });

  it('says how far over budget this month is', () => {
    installFakeFirestore({
      users: [{ id: 'tenant1', roles: ['tenant'], budgetRevisions: [{ fromKey: '2026-12', amountPaise: 300_000 }] }],
    });
    expect(allText(renderCard())).toContain('₹1,000 over budget');
  });
});
