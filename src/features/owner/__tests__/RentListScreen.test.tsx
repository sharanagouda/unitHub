import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { onSnapshot } from '@react-native-firebase/firestore';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { addMonthsToKey, periodKeyLabel, todayIST } from '@domain/dates';
import { fakeUser } from '../../testUtils/fixtures';
import { collectingPeriodKey } from '@domain/rent/collection';
import type { OwnerRentStackParamList } from '@navigation/types';
import { Badge } from '@ui/components/Badge';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeFloor, fakePayment, fakeProperty, fakeRentPeriod, fakeTenancy, fakeUnit } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { RentListScreen } from '../RentListScreen';
import { mockDeviceOffline } from '../../testUtils/network';

type Props = NativeStackScreenProps<OwnerRentStackParamList, 'RentList'>;

// The month being collected under the default setting (arrears = last month).
const THIS_MONTH = collectingPeriodKey(todayIST());

function renderRentList() {
  const navigation = { navigate: jest.fn() } as unknown as Props['navigation'];
  const route = { key: 'RentList', name: 'RentList' as const, params: undefined };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <RentListScreen navigation={navigation} route={route} uid="owner1" />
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

function badgeLabels(renderer: ReactTestRenderer): string[] {
  return renderer.root.findAllByType(Badge).map(b => b.props.label as string);
}

// Status is computed live from actual payments (see @domain/rent/status.ts),
// not trusted off the period doc's own stored `status` field — so making
// t1's current-month period genuinely "Paid" here means seeding a real
// payment that fully covers it, not just setting `status: 'paid'` on the
// period fixture.
function seedTwoTenanciesWithStatuses() {
  installFakeFirestore({
    tenancies: [
      fakeTenancy({ id: 't1', tenantName: 'Rahul' }),
      fakeTenancy({ id: 't2', tenantName: 'Priya' }),
    ],
    rentPeriods: [
      fakeRentPeriod({ id: 'p1', tenancyId: 't1', key: THIS_MONTH, expectedPaise: 1_800_000 }),
      fakeRentPeriod({ id: 'p2', tenancyId: 't2', key: THIS_MONTH, expectedPaise: 1_800_000 }),
    ],
    rentPayments: [
      fakePayment({
        id: 'pay1',
        tenancyId: 't1',
        amountPaise: 1_800_000,
        allocations: [{ rentPeriodId: 'p1', amountPaise: 1_800_000 }],
      }),
    ],
  });
}

/**
 * Picks the smallest (fewest-descendant) match — a row's own onPress (now
 * that each row can carry a status Badge with the same label text as a
 * filter chip, e.g. "Paid") also matches "contains a ThemedText with this
 * text", so a plain `.find()` can see two onPress-bearing candidates for
 * the same label. The filter chip is the shallower one.
 */
function pressByText(renderer: ReactTestRenderer, text: string) {
  const matches = renderer.root.findAll(
    (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === text),
  );
  const node = matches.reduce((smallest, m) =>
    m.findAll(() => true).length < smallest.findAll(() => true).length ? m : smallest,
  );
  act(() => {
    (node.props as { onPress: () => void }).onPress();
  });
}

describe('RentListScreen', () => {
  it('shows a loading state before any snapshot arrives', () => {
    jest.mocked(onSnapshot).mockImplementation(() => () => {});
    const { renderer } = renderRentList();
    expect(allText(renderer)).toContain('Loading your tenancies');
  });

  it('shows an empty state with no tenancies', () => {
    installFakeFirestore({ tenancies: [], rentPeriods: [] });
    const { renderer } = renderRentList();
    expect(allText(renderer)).toContain('No tenancies yet');
  });

  it('lists each of the owner’s tenancies under "All", active and ended alike', () => {
    installFakeFirestore({
      tenancies: [
        fakeTenancy({ id: 't1', tenantName: 'Rahul', status: 'active' }),
        fakeTenancy({ id: 't2', tenantName: 'Priya', status: 'ended' }),
      ],
      rentPeriods: [],
    });
    const { renderer } = renderRentList();
    const text = allText(renderer);
    expect(text).toContain('Rahul');
    expect(text).toContain('Priya');
  });

  it('navigates to that tenancy’s ledger when a row is tapped', () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul' })], rentPeriods: [] });
    const { renderer, navigation } = renderRentList();
    pressByText(renderer, 'Rahul');
    expect(navigation.navigate).toHaveBeenCalledWith('Ledger', { tenancyId: 't1' });
  });

  it('flags cached data as offline, and drops the flag once the server answers', () => {
    jest.useFakeTimers();
    mockDeviceOffline();
    installFakeFirestore({ tenancies: [fakeTenancy({ tenantName: 'Rahul' })], rentPeriods: [] }, { fromCache: true });
    const { renderer: offline } = renderRentList();
    act(() => jest.advanceTimersByTime(500)); // past OfflineBanner's show-delay
    expect(allText(offline)).toContain("You're offline");
    expect(allText(offline)).toContain('Rahul');

    installFakeFirestore({ tenancies: [fakeTenancy({ tenantName: 'Rahul' })], rentPeriods: [] });
    const { renderer: online } = renderRentList();
    act(() => jest.advanceTimersByTime(500));
    expect(allText(online)).not.toContain("You're offline");
    jest.useRealTimers();
  });

  describe('last-paid date', () => {
    it('shows the most recent payment date on a tenancy row', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul' })],
        rentPeriods: [],
        rentPayments: [
          fakePayment({ id: 'p1', tenancyId: 't1', paidOn: '2026-09-05' }),
          fakePayment({ id: 'p2', tenancyId: 't1', paidOn: '2026-10-05' }),
        ],
      });
      const { renderer } = renderRentList();
      expect(allText(renderer)).toContain('Last paid 5 Oct 2026');
    });

    it('shows no paid-date suffix for a tenancy with no payments yet', () => {
      installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', tenantName: 'NewTenant' })], rentPeriods: [], rentPayments: [] });
      const { renderer } = renderRentList();
      expect(allText(renderer)).not.toContain('Last paid');
    });
  });

  describe('status filter', () => {
    it('narrows to tenancies whose current-month period matches the selected status', () => {
      seedTwoTenanciesWithStatuses();
      const { renderer } = renderRentList();

      pressByText(renderer, 'Paid');
      let text = allText(renderer);
      expect(text).toContain('Rahul');
      expect(text).not.toContain('Priya');

      pressByText(renderer, 'Pending');
      text = allText(renderer);
      expect(text).toContain('Priya');
      expect(text).not.toContain('Rahul');
    });

    it('excludes a tenancy with no current-month period from every specific filter, but keeps it under All', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantName: 'NewTenant' })],
        rentPeriods: [],
      });
      const { renderer } = renderRentList();

      expect(allText(renderer)).toContain('NewTenant');

      pressByText(renderer, 'Paid');
      expect(allText(renderer)).not.toContain('NewTenant');

      pressByText(renderer, 'Partial');
      expect(allText(renderer)).not.toContain('NewTenant');

      pressByText(renderer, 'Pending');
      expect(allText(renderer)).not.toContain('NewTenant');

      pressByText(renderer, 'All');
      expect(allText(renderer)).toContain('NewTenant');
    });

    it('changes the empty-state copy per filter', () => {
      seedTwoTenanciesWithStatuses();
      const { renderer } = renderRentList();

      pressByText(renderer, 'Partial');
      expect(allText(renderer)).toContain(`No partial tenancies for ${periodKeyLabel(THIS_MONTH)}`);
    });

    it('"Ended" shows only ended tenancies, regardless of their last period\'s rent status', () => {
      installFakeFirestore({
        tenancies: [
          fakeTenancy({ id: 't1', tenantName: 'Rahul', status: 'active' }),
          fakeTenancy({ id: 't2', tenantName: 'Priya', status: 'ended' }),
        ],
        rentPeriods: [],
      });
      const { renderer } = renderRentList();

      pressByText(renderer, 'Ended');
      const text = allText(renderer);
      expect(text).toContain('Priya');
      expect(text).not.toContain('Rahul');
    });

    it('shows ended-specific empty-state copy when there are no past tenants', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul', status: 'active' })],
        rentPeriods: [],
      });
      const { renderer } = renderRentList();

      pressByText(renderer, 'Ended');
      const text = allText(renderer);
      expect(text).toContain('No ended tenancies yet');
      expect(text).toContain("Tenants who've moved out will show up here.");
    });
  });

  describe('per-row status badge', () => {
    it('shows a colored Paid/Pending badge per tenancy, from its current-month period', () => {
      seedTwoTenanciesWithStatuses();
      const { renderer } = renderRentList();
      expect(badgeLabels(renderer)).toEqual(expect.arrayContaining(['Paid', 'Pending']));
    });

    it('shows no status badge for a tenancy with no current-month period', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantName: 'NewTenant' })],
        rentPeriods: [],
      });
      const { renderer } = renderRentList();
      expect(badgeLabels(renderer)).toEqual([]);
    });

    it('shows the pending amount right on the row for a partially paid tenancy', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul' })],
        rentPeriods: [fakeRentPeriod({ id: 'p1', tenancyId: 't1', key: THIS_MONTH, expectedPaise: 1_800_000 })],
        rentPayments: [
          fakePayment({
            id: 'pay1',
            tenancyId: 't1',
            amountPaise: 1_200_000,
            allocations: [{ rentPeriodId: 'p1', amountPaise: 1_200_000 }],
          }),
        ],
      });
      const { renderer } = renderRentList();
      expect(allText(renderer)).toContain('₹6,000 pending');
    });

    it('shows the full expected amount as pending for an unpaid tenancy, and nothing for a fully paid one', () => {
      seedTwoTenanciesWithStatuses();
      const { renderer } = renderRentList();
      const text = allText(renderer);
      expect(text).toContain('₹18,000 pending'); // Priya — fully pending
      expect(text).not.toContain('₹0 pending'); // Rahul — fully paid, no pending suffix at all
    });

    it('shows both the status badge and the Ended badge for an ended tenancy with a final period', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul', status: 'ended' })],
        rentPeriods: [fakeRentPeriod({ id: 'p1', tenancyId: 't1', key: THIS_MONTH, expectedPaise: 1_800_000 })],
        rentPayments: [
          fakePayment({
            id: 'pay1',
            tenancyId: 't1',
            amountPaise: 1_800_000,
            allocations: [{ rentPeriodId: 'p1', amountPaise: 1_800_000 }],
          }),
        ],
      });
      const { renderer } = renderRentList();
      expect(badgeLabels(renderer)).toEqual(expect.arrayContaining(['Paid', 'Ended']));
    });
  });

  describe('location label', () => {
    it('shows floor + unit + BHK on each row, so two tenants sharing a name are still distinguishable', () => {
      installFakeFirestore({
        tenancies: [
          fakeTenancy({ id: 't1', tenantName: 'Rahul', unitId: 'unit1' }),
          fakeTenancy({ id: 't2', tenantName: 'Rahul', unitId: 'unit2' }),
        ],
        rentPeriods: [],
        units: [
          fakeUnit({ id: 'unit1', propertyId: 'prop1', floorId: 'floor1', label: '101', bhkType: '1 BHK' }),
          fakeUnit({ id: 'unit2', propertyId: 'prop1', floorId: 'floor2', label: '201', bhkType: '2 BHK' }),
        ],
        floors: [
          fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' }),
          fakeFloor({ id: 'floor2', propertyId: 'prop1', label: '1st Floor' }),
        ],
        properties: [fakeProperty({ id: 'prop1' })],
      });
      const { renderer } = renderRentList();
      const text = allText(renderer);
      expect(text).toContain('Ground Floor · 101 · 1 BHK');
      expect(text).toContain('1st Floor · 201 · 2 BHK');
    });

    it('omits the property name when the owner has only one property', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul', unitId: 'unit1' })],
        rentPeriods: [],
        units: [fakeUnit({ id: 'unit1', propertyId: 'prop1', floorId: 'floor1', label: '101' })],
        floors: [fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' })],
        properties: [fakeProperty({ id: 'prop1', name: 'Shanti Residency' })],
      });
      const { renderer } = renderRentList();
      expect(allText(renderer)).not.toContain('Shanti Residency');
    });

    it('prefixes the property name once the owner has more than one, so two houses never read as merged', () => {
      installFakeFirestore({
        tenancies: [
          fakeTenancy({ id: 't1', tenantName: 'Rahul', unitId: 'unit1' }),
          fakeTenancy({ id: 't2', tenantName: 'Priya', unitId: 'unit2' }),
        ],
        rentPeriods: [],
        units: [
          fakeUnit({ id: 'unit1', propertyId: 'prop1', floorId: 'floor1', label: '101' }),
          fakeUnit({ id: 'unit2', propertyId: 'prop2', floorId: 'floor2', label: '101' }),
        ],
        floors: [
          fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' }),
          fakeFloor({ id: 'floor2', propertyId: 'prop2', label: 'Ground Floor' }),
        ],
        properties: [
          fakeProperty({ id: 'prop1', name: 'Shanti Residency' }),
          fakeProperty({ id: 'prop2', name: 'Green Park' }),
        ],
      });
      const { renderer } = renderRentList();
      const text = allText(renderer);
      expect(text).toContain('Shanti Residency · Ground Floor · 101');
      expect(text).toContain('Green Park · Ground Floor · 101');
    });
  });

  describe('rent collection setting', () => {
    function textOf(renderer: ReactTestRenderer): string {
      return renderer.root
        .findAllByType(ThemedText)
        .map(n => [n.props.children].flat().join(''))
        .join(' | ');
    }

    it('defaults to collecting last month (after the month)', () => {
      seedTwoTenanciesWithStatuses();
      const { renderer } = renderRentList();
      expect(textOf(renderer)).toContain(`Collecting ${periodKeyLabel(THIS_MONTH)} rent (after the month)`);
      expect(badgeLabels(renderer)).toEqual(expect.arrayContaining(['Paid', 'Pending']));
    });

    it('collects the current month when the owner chose in advance', () => {
      const current = addMonthsToKey(THIS_MONTH, 1);
      installFakeFirestore({
        users: [fakeUser({ id: 'owner1', roles: ['owner'], rentCollection: 'advance' })],
        tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul' })],
        rentPeriods: [
          fakeRentPeriod({ id: 'last', tenancyId: 't1', key: THIS_MONTH, expectedPaise: 1_800_000 }),
          fakeRentPeriod({ id: 'now', tenancyId: 't1', key: current, expectedPaise: 1_800_000 }),
        ],
        rentPayments: [
          fakePayment({ id: 'pay1', tenancyId: 't1', amountPaise: 1_800_000, allocations: [{ rentPeriodId: 'last', amountPaise: 1_800_000 }] }),
        ],
      });
      const { renderer } = renderRentList();
      expect(textOf(renderer)).toContain(`Collecting ${periodKeyLabel(current)} rent (in advance)`);
      // Last month is paid, but in advance mode the row reflects this month.
      expect(badgeLabels(renderer)).toEqual(['Pending']);
    });

    it('shows no "Collecting" caption when no tenancy is active', () => {
      installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', status: 'ended' })] });
      const { renderer } = renderRentList();
      expect(textOf(renderer)).not.toContain('Collecting');
    });
  });

  describe('Remind (DECISIONS #30)', () => {
    it('shows Remind on a tenant whose rent is overdue, opening WhatsApp / SMS with the reminder', () => {
      const alert = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(() => {});
      installFakeFirestore({
        tenancies: [
          fakeTenancy({ id: 't1', tenantName: 'Rahul', tenantPhone: '+919876543210', moveInDate: '2025-01-01', dueDay: 1 }),
        ],
        rentPeriods: [],
      });
      const { renderer } = renderRentList();
      const remind = renderer.root.find(n => n.props.accessibilityLabel === 'Remind Rahul' && typeof n.props.onPress === 'function');
      act(() => remind.props.onPress());
      expect(alert).toHaveBeenCalledWith('Remind Rahul', expect.any(String), expect.any(Array));
    });

    it('has no Remind when everything is paid', () => {
      installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul', status: 'ended' })], rentPeriods: [] });
      const { renderer } = renderRentList();
      expect(renderer.root.findAll(n => n.props.accessibilityLabel === 'Remind Rahul')).toHaveLength(0);
    });
  });
});
