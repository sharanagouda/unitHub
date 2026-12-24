import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, Image } from 'react-native';
import { onSnapshot, updateDoc } from '@react-native-firebase/firestore';
import { todayIST } from '@domain/dates';
import { collectingPeriodKey } from '@domain/rent/collection';
import { Badge } from '@ui/components/Badge';
import { StatCard } from '@ui/components/StatCard';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeFloor, fakePayment, fakeProperty, fakeRentPeriod, fakeRepair, fakeTenancy, fakeUnit } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { OwnerHomeScreen } from '../OwnerHomeScreen';
import { FloorsAccordion } from '@features/units/FloorListScreen';
import { Linking } from 'react-native';
import { REMINDERS_KEY } from '@lib/reminders';
import { createMMKV } from 'react-native-mmkv';
import { mockDeviceOffline } from '../../testUtils/network';

type Nav = Parameters<typeof OwnerHomeScreen>[0]['navigation'];

// The month being collected under the default setting (arrears = last month).
const THIS_MONTH = collectingPeriodKey(todayIST());

function renderOwnerHome() {
  const navigation = { navigate: jest.fn() } as unknown as Nav;
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <OwnerHomeScreen navigation={navigation} uid="owner1" />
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

function pressByText(renderer: ReactTestRenderer, text: string) {
  const node = renderer.root.find(
    (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === text),
  );
  act(() => {
    (node.props as { onPress: () => void }).onPress();
  });
}

function statCardValue(renderer: ReactTestRenderer, label: string): string {
  const card = renderer.root.findAllByType(StatCard).find(c => c.props.label === label);
  if (!card) throw new Error(`No StatCard labeled "${label}"`);
  return card.props.value;
}

describe('OwnerHomeScreen', () => {
  it('shows a loading state before any snapshot arrives', () => {
    jest.mocked(onSnapshot).mockImplementation(() => () => {});
    const { renderer } = renderOwnerHome();
    expect(allText(renderer)).toContain('Loading your dashboard');
  });

  describe('no properties yet', () => {
    it('shows the empty state and an "+ Add property" action', () => {
      installFakeFirestore({ properties: [], tenancies: [] });
      const { renderer } = renderOwnerHome();
      expect(allText(renderer)).toContain('No properties yet');
      expect(allText(renderer)).toContain('+ Add property');
    });

    it('navigates to AddProperty from the empty-state action', () => {
      installFakeFirestore({ properties: [], tenancies: [] });
      const { renderer, navigation } = renderOwnerHome();
      pressByText(renderer, '+ Add property');
      expect(navigation.navigate).toHaveBeenCalledWith('AddProperty');
    });
  });

  describe('more than one property', () => {
    function seedTwoProperties() {
      installFakeFirestore({
        properties: [
          fakeProperty({ id: 'prop1', name: 'Shanti Residency' }),
          fakeProperty({ id: 'prop2', name: 'Second House' }),
        ],
        units: [
          fakeUnit({ id: 'u1', propertyId: 'prop1', status: 'active' }),
          fakeUnit({ id: 'u2', propertyId: 'prop2', status: 'active' }),
          fakeUnit({ id: 'u3', propertyId: 'prop2', status: 'active' }),
        ],
        tenancies: [],
      });
    }

    it('shows a horizontal chip for every property, plus "+ Add new property"', () => {
      seedTwoProperties();
      const { renderer } = renderOwnerHome();
      const text = allText(renderer);
      expect(text).toContain('Shanti Residency');
      expect(text).toContain('Second House');
      expect(text).toContain('+ Add new property');
    });

    it('defaults to the first property’s full dashboard', () => {
      seedTwoProperties();
      const { renderer } = renderOwnerHome();
      const text = allText(renderer);
      expect(text).toContain('Occupied');
      expect(text).toContain('1 Unit'); // prop1 has 1 active unit
    });

    it('switches the whole dashboard to the tapped property’s own data', () => {
      seedTwoProperties();
      const { renderer } = renderOwnerHome();
      expect(allText(renderer)).toContain('1 Unit');

      pressByText(renderer, 'Second House');
      const text = allText(renderer);
      expect(text).toContain('2 Units'); // prop2 has 2 active units
      expect(text).not.toContain('1 Unit');
    });

    it('"+ Add new property" navigates to AddProperty', () => {
      seedTwoProperties();
      const { renderer, navigation } = renderOwnerHome();
      pressByText(renderer, '+ Add new property');
      expect(navigation.navigate).toHaveBeenCalledWith('AddProperty');
    });

    it('does not show the single-property "+ Add property" escape hatch when there’s already a chip for it', () => {
      seedTwoProperties();
      const { renderer } = renderOwnerHome();
      expect(allText(renderer)).not.toContain('+ Add property');
    });

    it('orders chips oldest-created first, so a newly added property appends to the end instead of jumping to first', () => {
      installFakeFirestore({
        properties: [
          // Seeded out of creation order on purpose — Firestore's own
          // query has no guaranteed order, so the component must sort,
          // not just trust whatever order the query happens to return.
          fakeProperty({ id: 'prop2', name: 'Second House', createdAt: { toDate: () => new Date('2026-02-01') } }),
          fakeProperty({ id: 'prop1', name: 'Shanti Residency', createdAt: { toDate: () => new Date('2026-01-01') } }),
        ],
        tenancies: [],
      });
      const { renderer } = renderOwnerHome();
      const text = allText(renderer);
      expect(text.indexOf('Shanti Residency')).toBeLessThan(text.indexOf('Second House'));
      // The older property is selected by default, shown as the heading.
      expect(text.indexOf('Shanti Residency')).toBeLessThan(text.indexOf('Quick actions'));
    });

    it('treats a property with no createdAt (predates the field) as the oldest, not the newest', () => {
      installFakeFirestore({
        properties: [
          fakeProperty({ id: 'prop2', name: 'Newer', createdAt: { toDate: () => new Date('2026-02-01') } }),
          fakeProperty({ id: 'prop1', name: 'Predates createdAt' }),
        ],
        tenancies: [],
      });
      const { renderer } = renderOwnerHome();
      const text = allText(renderer);
      expect(text.indexOf('Predates createdAt')).toBeLessThan(text.indexOf('Newer'));
    });

    it('hides an archived property from the chip row entirely', () => {
      installFakeFirestore({
        properties: [
          fakeProperty({ id: 'prop1', name: 'Shanti Residency' }),
          fakeProperty({ id: 'prop2', name: 'Archived One', status: 'archived' }),
        ],
        tenancies: [],
      });
      const { renderer } = renderOwnerHome();
      expect(allText(renderer)).not.toContain('Archived One');
    });

    it('long-pressing a chip prompts to remove it, and archives on confirm', () => {
      jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
        buttons?.find(b => b.text === 'Remove')?.onPress?.();
      });
      seedTwoProperties();
      const { renderer } = renderOwnerHome();

      const chip = renderer.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onLongPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === 'Second House'),
      );
      act(() => {
        (chip.props as { onLongPress: () => void }).onLongPress();
      });

      expect(Alert.alert).toHaveBeenCalledWith(
        expect.stringContaining('Remove'),
        expect.stringContaining('Second House'),
        expect.anything(),
      );
      expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { status: 'archived' });
    });

    it('does not archive anything when the remove prompt is cancelled', () => {
      jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      seedTwoProperties();
      const { renderer } = renderOwnerHome();

      const chip = renderer.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onLongPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === 'Second House'),
      );
      act(() => {
        (chip.props as { onLongPress: () => void }).onLongPress();
      });

      expect(updateDoc).not.toHaveBeenCalled();
    });
  });

  describe('exactly one property — the full dashboard', () => {
    it('shows the property name and active unit count', () => {
      installFakeFirestore({
        properties: [fakeProperty({ id: 'prop1', name: 'Shanti Residency' })],
        tenancies: [],
        units: [
          fakeUnit({ id: 'u1', propertyId: 'prop1', status: 'active' }),
          fakeUnit({ id: 'u2', propertyId: 'prop1', status: 'active' }),
          fakeUnit({ id: 'u3', propertyId: 'prop1', status: 'archived' }),
        ],
      });
      const { renderer } = renderOwnerHome();
      const text = allText(renderer);
      expect(text).toContain('Shanti Residency');
      expect(text).toContain('2 Units'); // archived unit excluded
    });

    it('offers "+ Add property" as an escape hatch from the single-property dashboard too', () => {
      installFakeFirestore({ properties: [fakeProperty({ id: 'prop1' })], tenancies: [] });
      const { renderer, navigation } = renderOwnerHome();
      pressByText(renderer, '+ Add property');
      expect(navigation.navigate).toHaveBeenCalledWith('AddProperty');
    });

    it('counts occupied vs vacant units from active tenancies, not from ended ones', () => {
      installFakeFirestore({
        properties: [fakeProperty({ id: 'prop1' })],
        units: [
          fakeUnit({ id: 'u1', propertyId: 'prop1', status: 'active' }),
          fakeUnit({ id: 'u2', propertyId: 'prop1', status: 'active' }),
          fakeUnit({ id: 'u3', propertyId: 'prop1', status: 'active' }),
        ],
        tenancies: [
          fakeTenancy({ id: 't1', unitId: 'u1', status: 'active' }),
          // u2 was occupied, but that tenancy ended — reads as vacant.
          fakeTenancy({ id: 't2', unitId: 'u2', status: 'ended' }),
        ],
      });
      const { renderer } = renderOwnerHome();
      const text = allText(renderer);
      expect(text).toContain('Occupied');
      expect(text).toContain('Vacant');
      // 1 occupied (u1), 2 vacant (u2's tenancy ended, u3 never had one).
      const statValues = renderer.root
        .findAllByType(ThemedText)
        .map(n => n.props.children)
        .filter((c): c is string => c === '1' || c === '2');
      expect(statValues).toEqual(expect.arrayContaining(['1', '2']));
    });

    it('sums this month’s rent periods for the pending stat and progress row, ignoring other months', () => {
      // paidPaise/status computed live via computeLedger from actual
      // payments — see its own doc comment: the period doc's own stored
      // paidPaise is a write-once-at-creation cache, never updated when a
      // payment is recorded, so seeding it directly here (without a real
      // payment) wouldn't exercise what the dashboard actually does.
      installFakeFirestore({
        properties: [fakeProperty({ id: 'prop1' })],
        units: [fakeUnit({ id: 'unit1', propertyId: 'prop1' })],
        tenancies: [fakeTenancy({ id: 't1' })],
        rentPeriods: [
          fakeRentPeriod({ id: 'p1', key: THIS_MONTH, expectedPaise: 1_800_000 }),
          fakeRentPeriod({ id: 'p2', key: THIS_MONTH, expectedPaise: 1_500_000 }),
          // A different month — must not be counted.
          fakeRentPeriod({ id: 'p3', key: '2020-01', expectedPaise: 9_000_000 }),
        ],
        rentPayments: [
          fakePayment({ id: 'pay1', amountPaise: 1_000_000, allocations: [{ rentPeriodId: 'p1', amountPaise: 1_000_000 }] }),
          fakePayment({ id: 'pay2', amountPaise: 1_500_000, allocations: [{ rentPeriodId: 'p2', amountPaise: 1_500_000 }] }),
        ],
      });
      const { renderer } = renderOwnerHome();
      const text = allText(renderer);
      // Expected 33,000 paid 25,000 pending 8,000 — none of the ₹90,000 outlier.
      expect(text).toContain('₹8,000');
      expect(text).toContain('₹25,000');
      expect(text).toContain('₹33,000');
      expect(text).not.toContain('90,000');
    });

    it('reflects a payment recorded after the period was created — the live point of this screen’s own fix', () => {
      installFakeFirestore({
        properties: [fakeProperty({ id: 'prop1' })],
        units: [fakeUnit({ id: 'unit1', propertyId: 'prop1' })],
        tenancies: [fakeTenancy({ id: 't1' })],
        rentPeriods: [fakeRentPeriod({ id: 'p1', key: THIS_MONTH, expectedPaise: 1_800_000 })],
        // No rentPayments at all yet — the period's own cached paidPaise is
        // whatever it was written as at creation (0, per fakeRentPeriod's
        // default), same as a brand-new period in production.
      });
      const { renderer } = renderOwnerHome();
      expect(statCardValue(renderer, 'Rent pending')).toBe('₹18,000');

      installFakeFirestore({
        properties: [fakeProperty({ id: 'prop1' })],
        units: [fakeUnit({ id: 'unit1', propertyId: 'prop1' })],
        tenancies: [fakeTenancy({ id: 't1' })],
        rentPeriods: [fakeRentPeriod({ id: 'p1', key: THIS_MONTH, expectedPaise: 1_800_000 })],
        rentPayments: [
          fakePayment({ id: 'pay1', amountPaise: 1_800_000, allocations: [{ rentPeriodId: 'p1', amountPaise: 1_800_000 }] }),
        ],
      });
      const { renderer: afterPayment } = renderOwnerHome();
      expect(statCardValue(afterPayment, 'Rent pending')).toBe('₹0');
    });

    it('flags cached data as offline, and drops the flag once the server answers', () => {
      jest.useFakeTimers();
      mockDeviceOffline();
      installFakeFirestore({ properties: [fakeProperty({ id: 'prop1' })], tenancies: [] }, { fromCache: true });
      const { renderer: offline } = renderOwnerHome();
      act(() => jest.advanceTimersByTime(500)); // past OfflineBanner's show-delay
      expect(allText(offline)).toContain("You're offline");

      installFakeFirestore({ properties: [fakeProperty({ id: 'prop1' })], tenancies: [] });
      const { renderer: online } = renderOwnerHome();
      act(() => jest.advanceTimersByTime(500));
      expect(allText(online)).not.toContain("You're offline");
      jest.useRealTimers();
    });

    describe('Quick actions', () => {
      it('"+ Add Rent" crosses to the Rent tab\'s list, not a ledger left open there', () => {
        installFakeFirestore({ properties: [fakeProperty({ id: 'prop1' })], tenancies: [fakeTenancy()] });
        const { renderer, navigation } = renderOwnerHome();
        pressByText(renderer, '+ Add Rent');
        expect(navigation.navigate).toHaveBeenCalledWith('Rent', { screen: 'RentList', pop: true });
      });

      it('"+ Add Rent" is hidden with no tenancies — there is no Rent tab then', () => {
        installFakeFirestore({ properties: [fakeProperty({ id: 'prop1' })], tenancies: [] });
        const { renderer } = renderOwnerHome();
        expect(allText(renderer)).not.toContain('+ Add Rent');
      });

      it('"+ Add Repair" opens the expenses form, pre-defaulted to the Repairs category', () => {
        installFakeFirestore({ properties: [fakeProperty({ id: 'prop1' })], tenancies: [] });
        const { renderer, navigation } = renderOwnerHome();
        pressByText(renderer, '+ Add Repair');
        expect(navigation.navigate).toHaveBeenCalledWith('AddExpense');
      });

      it('"+ Add Tenant" reveals the vacant unit\'s floor rather than navigating straight there, even when there\'s only one', () => {
        installFakeFirestore({
          properties: [fakeProperty({ id: 'prop1' })],
          floors: [fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' })],
          units: [
            fakeUnit({ id: 'u1', propertyId: 'prop1', floorId: 'floor1', label: 'G-01', status: 'active' }),
            fakeUnit({ id: 'u2', propertyId: 'prop1', floorId: 'floor1', label: 'G-02', status: 'active' }),
          ],
          tenancies: [fakeTenancy({ id: 't1', unitId: 'u1', status: 'active' })], // only u2 is vacant
        });
        const { renderer, navigation } = renderOwnerHome();
        expect(allText(renderer)).not.toContain('G-02'); // collapsed before pressing

        pressByText(renderer, '+ Add Tenant');
        expect(navigation.navigate).not.toHaveBeenCalledWith('AddTenant', expect.anything());
        expect(allText(renderer)).toContain('G-02'); // its floor is now expanded instead
      });

      it('"+ Add Tenant" reveals the floors instead of guessing when more than one unit is vacant', () => {
        installFakeFirestore({
          properties: [fakeProperty({ id: 'prop1' })],
          floors: [
            fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' }),
            fakeFloor({ id: 'floor2', propertyId: 'prop1', label: '1st Floor' }),
          ],
          units: [
            fakeUnit({ id: 'u1', propertyId: 'prop1', floorId: 'floor1', label: 'G-01', status: 'active' }),
            fakeUnit({ id: 'u2', propertyId: 'prop1', floorId: 'floor2', label: 'F-01', status: 'active' }),
          ],
          tenancies: [], // both u1 and u2 are vacant — which one is ambiguous
        });
        const { renderer, navigation } = renderOwnerHome();
        expect(allText(renderer)).not.toContain('F-01'); // collapsed before pressing

        pressByText(renderer, '+ Add Tenant');
        expect(navigation.navigate).not.toHaveBeenCalledWith('AddTenant', expect.anything());
        const text = allText(renderer);
        expect(text).toContain('G-01'); // both vacant units' floors are now expanded
        expect(text).toContain('F-01');
      });

      it('omits "+ Add Tenant" when there are no vacant units', () => {
        installFakeFirestore({
          properties: [fakeProperty({ id: 'prop1' })],
          units: [fakeUnit({ id: 'u1', propertyId: 'prop1', status: 'active' })],
          tenancies: [fakeTenancy({ id: 't1', unitId: 'u1', status: 'active' })],
        });
        const { renderer } = renderOwnerHome();
        expect(allText(renderer)).not.toContain('+ Add Tenant');
      });

      it('"List Vacancy" expands every floor that has a vacant unit, showing which floor/unit it is', () => {
        installFakeFirestore({
          properties: [fakeProperty({ id: 'prop1' })],
          floors: [
            fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' }),
            fakeFloor({ id: 'floor2', propertyId: 'prop1', label: '1st Floor' }),
          ],
          units: [
            fakeUnit({ id: 'u1', propertyId: 'prop1', floorId: 'floor1', label: 'G-01', status: 'active' }),
            fakeUnit({ id: 'u2', propertyId: 'prop1', floorId: 'floor2', label: 'F-01', status: 'active' }),
          ],
          tenancies: [fakeTenancy({ id: 't1', unitId: 'u1', status: 'active' })], // u2 stays vacant
        });
        const { renderer } = renderOwnerHome();
        expect(allText(renderer)).not.toContain('F-01'); // collapsed before pressing

        pressByText(renderer, 'List Vacancy');
        // The unit list only: the Rent due card also names Rahul's unit G-01.
        const units = renderer.root.findByType(FloorsAccordion);
        const text = units.findAllByType(ThemedText).map(n => n.props.children).join(' | ');
        expect(text).toContain('F-01'); // the vacant unit's floor is now expanded
        expect(text).not.toContain('G-01'); // the occupied-only floor stays collapsed
      });
    });

    describe('Units', () => {
      it('embeds the floor-grouped unit list inline', () => {
        installFakeFirestore({
          properties: [fakeProperty({ id: 'prop1' })],
          floors: [fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' })],
          units: [fakeUnit({ id: 'u1', propertyId: 'prop1', floorId: 'floor1', label: 'G-01', bhkType: '1 BHK' })],
          tenancies: [],
        });
        const { renderer } = renderOwnerHome();
        expect(allText(renderer)).toContain('Ground Floor');
        pressByText(renderer, 'Ground Floor');
        const text = allText(renderer);
        expect(text).toContain('G-01');
        expect(text).toContain('1 BHK');
        expect(badgeLabels(renderer)).toContain('Vacant');
      });
    });

    describe('Open issues', () => {
      it('shows an Open issues section with open repairs, filtering out completed ones', () => {
        installFakeFirestore({
          properties: [fakeProperty({ id: 'prop1' })],
          tenancies: [],
          repairs: [
            fakeRepair({ id: 'r1', ownerId: 'owner1', unitId: 'unit1', title: 'Leaking tap', status: 'open' }),
            fakeRepair({ id: 'r2', ownerId: 'owner1', unitId: 'unit1', title: 'Broken fan', status: 'completed' }),
          ],
          units: [fakeUnit({ id: 'unit1', ownerId: 'owner1', propertyId: 'prop1', label: '101' })],
        });
        const { renderer } = renderOwnerHome();
        const text = allText(renderer);
        expect(text).toContain('Open issues');
        expect(text).toContain('Leaking tap');
        expect(text).toContain('Unit 101');
        expect(text).not.toContain('Broken fan');
      });

      it('shows no Open issues section when there are none', () => {
        installFakeFirestore({ properties: [fakeProperty({ id: 'prop1' })], tenancies: [], repairs: [] });
        const { renderer } = renderOwnerHome();
        expect(allText(renderer)).not.toContain('Open issues');
      });

      it('lists only the first 3 open issues, with "See all" opening Expenses → Issues', () => {
        installFakeFirestore({
          properties: [fakeProperty({ id: 'prop1' })],
          tenancies: [],
          repairs: [1, 2, 3, 4, 5].map(i =>
            fakeRepair({ id: `r${i}`, ownerId: 'owner1', unitId: 'unit1', title: `Issue ${i}`, status: 'open' }),
          ),
          units: [fakeUnit({ id: 'unit1', ownerId: 'owner1', propertyId: 'prop1' })],
        });
        const { renderer, navigation } = renderOwnerHome();
        const text = allText(renderer);
        expect(text.match(/Issue \d/g)).toHaveLength(3);
        pressByText(renderer, 'See all 5 in Issues');
        expect(navigation.navigate).toHaveBeenCalledWith('Expenses', {
          screen: 'ExpenseList',
          params: { section: 'issues' },
          pop: true,
        });
      });

      it('has no "See all" with 3 or fewer open issues', () => {
        installFakeFirestore({
          properties: [fakeProperty({ id: 'prop1' })],
          tenancies: [],
          repairs: [fakeRepair({ id: 'r1', ownerId: 'owner1', unitId: 'unit1', title: 'Leaking tap', status: 'open' })],
          units: [fakeUnit({ id: 'unit1', ownerId: 'owner1', propertyId: 'prop1' })],
        });
        expect(allText(renderOwnerHome().renderer)).not.toContain('See all');
      });

      it('tapping an open issue navigates to RepairDetail', () => {
        installFakeFirestore({
          properties: [fakeProperty({ id: 'prop1' })],
          tenancies: [],
          repairs: [fakeRepair({ id: 'r1', ownerId: 'owner1', unitId: 'unit1', title: 'Leaking tap', status: 'open' })],
          units: [fakeUnit({ id: 'unit1', ownerId: 'owner1', propertyId: 'prop1' })],
        });
        const { renderer, navigation } = renderOwnerHome();
        pressByText(renderer, 'Leaking tap');
        expect(navigation.navigate).toHaveBeenCalledWith('RepairDetail', { repairId: 'r1' });
      });

      it("shows a thumbnail of the issue's first photo and opens the zoom viewer on tap", () => {
        installFakeFirestore({
          properties: [fakeProperty({ id: 'prop1' })],
          tenancies: [],
          repairs: [
            fakeRepair({
              id: 'r1',
              ownerId: 'owner1',
              unitId: 'unit1',
              title: 'Leaking tap',
              status: 'open',
              photoUrls: ['https://x.test/a.jpg'],
            }),
          ],
          units: [fakeUnit({ id: 'unit1', ownerId: 'owner1', propertyId: 'prop1' })],
        });
        const { renderer } = renderOwnerHome();

        const thumb = renderer.root
          .findAll(
            (n: ReactTestInstance) =>
              typeof n.props.onPress === 'function' &&
              n.findAllByType(Image).some(img => (img.props as { source: { uri: string } }).source.uri === 'https://x.test/a.jpg'),
          )
          .reduce((best, m) => (m.findAll(() => true).length < best.findAll(() => true).length ? m : best));
        act(() => {
          (thumb.props as { onPress: () => void }).onPress();
        });

        expect(allText(renderer)).toContain('✕ Close');
      });
    });
  });

  describe('Rent due reminders', () => {
    function setup() {
      installFakeFirestore({
        properties: [fakeProperty({ id: 'prop1' })],
        units: [fakeUnit({ id: 'u1', propertyId: 'prop1', label: 'G-01', status: 'active' })],
        // Moved in last March and nothing paid: months of rent overdue.
        tenancies: [fakeTenancy({ id: 't1', unitId: 'u1', status: 'active' })],
        rentPeriods: [],
        rentPayments: [],
      });
    }

    afterEach(() => createMMKV().remove(REMINDERS_KEY));

    it('lists the overdue tenancy with a Remind button that opens WhatsApp with the message', () => {
      setup();
      const alertSpy = jest.spyOn(Alert, 'alert');
      const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
      const { renderer } = renderOwnerHome();
      const text = allText(renderer);
      expect(text).toContain('Rent due · 1 overdue');
      expect(text).toContain('Rahul · Unit G-01');

      const remind = renderer.root.find(
        (n: ReactTestInstance) => n.props.accessibilityLabel === 'Remind Rahul' && typeof n.props.onPress === 'function',
      );
      act(() => (remind.props as { onPress: () => void }).onPress());
      const buttons = alertSpy.mock.calls.at(-1)?.[2] ?? [];
      act(() => {
        buttons.find(btn => btn.text === 'WhatsApp')?.onPress?.();
      });
      const url = openSpy.mock.calls.at(-1)?.[0] ?? '';
      expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
      expect(decodeURIComponent(url)).toContain('Hi Rahul, a friendly reminder');
    });

    it('is hidden when rent reminders are switched off in More', () => {
      setup();
      createMMKV().set(REMINDERS_KEY, 'off');
      const { renderer } = renderOwnerHome();
      expect(allText(renderer)).not.toContain('Rent due');
    });
  });
});
