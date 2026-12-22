import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { getAuth } from '@react-native-firebase/auth';
import { writeBatch } from '@react-native-firebase/firestore';
import { addMonthsToKey, todayIST, toPeriodKey } from '@domain/dates';
import { collectingPeriodKey } from '@domain/rent/collection';
import { TextField } from '@ui/components/TextField';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeRentPeriod, fakeTenancy } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { ChargesScreen } from '../ChargesScreen';

const fakeAuth = { currentUser: { uid: 'owner1' } };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

// The month the form starts on: the one being collected (after the month).
const MONTH = collectingPeriodKey(todayIST());
const PREV = addMonthsToKey(MONTH, -1);

function renderScreen(monthKey?: string) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <ChargesScreen route={{ params: { tenancyId: 't1', ...(monthKey ? { monthKey } : {}) } }} />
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

function field(renderer: ReactTestRenderer, label: string) {
  return renderer.root.findAllByType(TextField).find(f => f.props.label === label)!;
}

function lastBatch() {
  return jest.mocked(writeBatch).mock.results.at(-1)?.value as { update: jest.Mock; commit: jest.Mock };
}

function setup(charges?: unknown[]) {
  installFakeFirestore({
    tenancies: [fakeTenancy({ id: 't1', moveInDate: '2026-03-01', ...(charges ? { charges } : {}) })],
    // Two months already written, rent only.
    rentPeriods: [PREV, MONTH].map(key =>
      fakeRentPeriod({ id: `t1_${key}`, key, lineItems: [], expectedPaise: 1_800_000 }),
    ),
  });
}

describe('ChargesScreen', () => {
  it('says rent only when there are no charges', () => {
    setup();
    expect(allText(renderScreen())).toContain('None — rent only.');
  });

  it('adds a monthly charge from the chosen month and updates the months already written', async () => {
    setup();
    const renderer = renderScreen();
    press(renderer, '+ Add charge');
    press(renderer, 'Maintenance');
    act(() => field(renderer, 'Amount (₹)').props.onChangeText('500'));
    expect(allText(renderer)).toContain(`Added to every month's rent from`);
    await act(async () => {
      press(renderer, 'Save');
    });

    const batch = lastBatch();
    expect(batch.update).toHaveBeenCalledWith(expect.objectContaining({ path: 'tenancies/t1' }), {
      charges: [{ id: expect.any(String), label: 'Maintenance', amountPaise: 50_000, fromKey: MONTH }],
    });
    // Only the month from which it applies changes; the one before doesn't.
    expect(batch.update).toHaveBeenCalledWith(expect.objectContaining({ path: `rentPeriods/t1_${MONTH}` }), {
      lineItems: [{ label: 'Maintenance', amountPaise: 50_000, chargeId: expect.any(String) }],
      expectedPaise: 1_850_000,
    });
    expect(batch.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: `rentPeriods/t1_${PREV}` }),
      expect.anything(),
    );
    expect(batch.commit).toHaveBeenCalled();
  });

  it('opens on a one-month charge for the month the Ledger passed', () => {
    setup();
    const renderer = renderScreen(PREV);
    expect(allText(renderer)).toContain('Add a charge');
    press(renderer, 'Water');
    act(() => field(renderer, 'Amount (₹)').props.onChangeText('300'));
    expect(allText(renderer)).toContain('only.');
  });

  it('stops a charge from a month, keeping it on earlier months', async () => {
    setup([{ id: 'm', label: 'Maintenance', amountPaise: 50_000, fromKey: '2026-03' }]);
    const renderer = renderScreen();
    expect(allText(renderer)).toContain('₹500/month · from Mar 2026');
    press(renderer, 'Stop');
    expect(allText(renderer)).toContain('Earlier months keep it.');
    await act(async () => {
      press(renderer, 'Stop charge');
    });
    expect(lastBatch().update).toHaveBeenCalledWith(expect.objectContaining({ path: 'tenancies/t1' }), {
      charges: [{ id: 'm', label: 'Maintenance', amountPaise: 50_000, fromKey: '2026-03', toKey: PREV }],
    });
  });

  it('lists charges that already ended under Earlier', () => {
    setup([{ id: 'w', label: 'Water', amountPaise: 20_000, fromKey: '2026-03', toKey: '2026-04' }]);
    const text = allText(renderScreen());
    expect(text).toContain('Earlier');
    expect(text).toContain('₹200/month · Mar 2026 – Apr 2026');
    expect(toPeriodKey(todayIST()) > '2026-04').toBe(true);
  });
});
