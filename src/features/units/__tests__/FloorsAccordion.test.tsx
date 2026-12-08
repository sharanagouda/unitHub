import { useState } from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { onSnapshot } from '@react-native-firebase/firestore';
import { asPropertyId, asUserId, type FloorId } from '@domain/ids';
import { Badge } from '@ui/components/Badge';
import { Icon } from '@ui/components/Icon';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeFloor, fakeProperty, fakeTenancy, fakeUnit } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { FloorsAccordion } from '../FloorListScreen';

type Nav = Parameters<typeof FloorsAccordion>[0]['navigation'];

// FloorsAccordion's expand state is controlled by its caller (OwnerHomeScreen
// in the real app) — this harness plays that role in tests, so pressing a
// floor row actually re-renders with the updated expand set.
function Harness({ propertyId, navigation }: { propertyId: string; navigation: Nav }) {
  const [expandedFloorIds, setExpandedFloorIds] = useState<ReadonlySet<FloorId>>(new Set());
  function toggleFloor(floorId: FloorId) {
    setExpandedFloorIds(prev => {
      const next = new Set(prev);
      if (next.has(floorId)) next.delete(floorId);
      else next.add(floorId);
      return next;
    });
  }
  return (
    <FloorsAccordion
      propertyId={asPropertyId(propertyId)}
      ownerId={asUserId('owner1')}
      navigation={navigation}
      expandedFloorIds={expandedFloorIds}
      onToggleFloor={toggleFloor}
    />
  );
}

function renderAccordion(propertyId = 'prop1') {
  const navigation = { navigate: jest.fn() } as unknown as Nav;
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <Harness propertyId={propertyId} navigation={navigation} />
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

// Picks the smallest (fewest-descendant) match — the row's own onPress
// also matches "contains this icon somewhere in its subtree" (the icon is
// nested inside the row), so a plain `.find()` sees both the row and the
// icon-only Pressable as candidates. Same disambiguation technique used
// elsewhere this session for nested Pressables.
function pressIcon(renderer: ReactTestRenderer, iconName: string) {
  const matches = renderer.root.findAll(
    (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(Icon).some(i => i.props.name === iconName),
  );
  const node = matches.reduce((smallest, m) =>
    m.findAll(() => true).length < smallest.findAll(() => true).length ? m : smallest,
  );
  act(() => {
    (node.props as { onPress: () => void }).onPress();
  });
}

describe('FloorsAccordion', () => {
  it('shows a loading state before any snapshot arrives', () => {
    jest.mocked(onSnapshot).mockImplementation(() => () => {});
    const { renderer } = renderAccordion();
    expect(allText(renderer)).toContain('Loading floors');
  });

  it('shows an empty state with no floors, with a way to add one', () => {
    installFakeFirestore({ properties: [fakeProperty({ id: 'prop1' })], floors: [], units: [], tenancies: [] });
    const { renderer, navigation } = renderAccordion('prop1');
    expect(allText(renderer)).toContain('No floors yet');

    pressByText(renderer, '+ Add floor');
    expect(navigation.navigate).toHaveBeenCalledWith('AddFloor', { propertyId: 'prop1' });
  });

  it('resolves past "Loading floors…" once the floors query itself settles empty, even if units/tenancies are still pending', () => {
    // Regression test: the loading gate used to be `floorsLoading ||
    // unitsLoading || tenanciesLoading`, which meant a still-pending
    // units/tenancies listener left the screen stuck on "Loading floors…"
    // forever, even after floors itself had already resolved to an empty
    // list — exactly what a brand-new owner with a fresh property hit.
    // installFakeFirestore resolves every query in the same tick, so this
    // needs its own onSnapshot mock that only ever settles the floors query.
    jest.mocked(onSnapshot).mockImplementation((ref: unknown, ...rest: unknown[]) => {
      const r = ref as { path: string };
      const next = rest.find(a => typeof a === 'function') as (snapshot: unknown) => void;
      if (r.path === 'floors') {
        next({ docs: [], metadata: { fromCache: false } });
      }
      // units/tenancies: never call next — simulates a still-pending listener.
      return () => {};
    });
    const { renderer } = renderAccordion('prop1');
    expect(allText(renderer)).toContain('No floors yet');
    expect(allText(renderer)).not.toContain('Loading floors');
  });

  it('lists only floors belonging to this property', () => {
    installFakeFirestore({
      properties: [fakeProperty({ id: 'prop1' })],
      floors: [
        fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' }),
        fakeFloor({ id: 'floor2', propertyId: 'prop2', label: 'Other Property Floor' }),
      ],
      units: [],
      tenancies: [],
    });
    const { renderer } = renderAccordion('prop1');
    const text = allText(renderer);
    expect(text).toContain('Ground Floor');
    expect(text).not.toContain('Other Property Floor');
  });

  describe('expanding a floor', () => {
    function seed() {
      installFakeFirestore({
        properties: [fakeProperty({ id: 'prop1' })],
        floors: [
          fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' }),
          fakeFloor({ id: 'floor2', propertyId: 'prop1', label: '1st Floor' }),
        ],
        units: [
          fakeUnit({ id: 'unit1', propertyId: 'prop1', floorId: 'floor1', label: '101' }),
          fakeUnit({ id: 'unit2', propertyId: 'prop1', floorId: 'floor2', label: '201' }),
        ],
        tenancies: [fakeTenancy({ id: 't1', unitId: 'unit1', status: 'active', tenantName: 'Rahul', tenantPhone: '+919876543210' })],
      });
    }

    it('shows the floor’s units only once tapped, and hides them again on a second tap', () => {
      seed();
      const { renderer } = renderAccordion('prop1');
      expect(allText(renderer)).not.toContain('101');

      pressByText(renderer, 'Ground Floor');
      expect(allText(renderer)).toContain('101');
      expect(allText(renderer)).not.toContain('201'); // the other floor stays collapsed

      pressByText(renderer, 'Ground Floor');
      expect(allText(renderer)).not.toContain('101');
    });

    it('can have more than one floor expanded at once', () => {
      seed();
      const { renderer } = renderAccordion('prop1');
      pressByText(renderer, 'Ground Floor');
      pressByText(renderer, '1st Floor');
      const text = allText(renderer);
      expect(text).toContain('101');
      expect(text).toContain('201');
    });

    it('shows an occupied unit with the tenant’s name + phone and an Occupied badge, navigating to Ledger on tap', () => {
      seed();
      const { renderer, navigation } = renderAccordion('prop1');
      pressByText(renderer, 'Ground Floor');

      expect(allText(renderer)).toContain('Rahul\n+91 98765 43210');
      expect(badgeLabels(renderer)).toContain('Occupied');

      pressByText(renderer, '101');
      expect(navigation.navigate).toHaveBeenCalledWith('Ledger', { tenancyId: 't1' });
    });

    it('offers a secondary "+" on an occupied unit to backfill a past tenant, without disturbing the row’s own tap', () => {
      seed();
      const { renderer, navigation } = renderAccordion('prop1');
      pressByText(renderer, 'Ground Floor');

      pressIcon(renderer, 'add');
      expect(navigation.navigate).toHaveBeenCalledWith('AddTenant', { unitId: 'unit1', forceEnded: true });

      jest.mocked(navigation.navigate).mockClear();
      pressByText(renderer, '101');
      expect(navigation.navigate).toHaveBeenCalledWith('Ledger', { tenancyId: 't1' });
    });

    it('shows no backfill "+" on a vacant unit — its own tap is already Add Tenant', () => {
      seed();
      const { renderer } = renderAccordion('prop1');
      pressByText(renderer, '1st Floor');

      const addIcons = renderer.root.findAll(
        (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(Icon).some(i => i.props.name === 'add'),
      );
      expect(addIcons).toHaveLength(0);
    });

    it('shows a vacant unit with a Vacant badge and no subtitle, navigating to AddTenant on tap', () => {
      seed();
      const { renderer, navigation } = renderAccordion('prop1');
      pressByText(renderer, '1st Floor');

      expect(badgeLabels(renderer)).toContain('Vacant');

      pressByText(renderer, '201');
      expect(navigation.navigate).toHaveBeenCalledWith('AddTenant', { unitId: 'unit2' });
    });

    it('shows the BHK type alongside the label in a vacant unit’s title when set', () => {
      installFakeFirestore({
        properties: [fakeProperty({ id: 'prop1' })],
        floors: [fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' })],
        units: [fakeUnit({ id: 'unit1', propertyId: 'prop1', floorId: 'floor1', label: '101', bhkType: '1 BHK' })],
      });
      const { renderer } = renderAccordion('prop1');
      pressByText(renderer, 'Ground Floor');
      expect(allText(renderer)).toContain('101 · 1 BHK');
    });

    it('shows the unit’s type in the title and the tenant’s name + number on their own subtitle lines when both are set', () => {
      installFakeFirestore({
        properties: [fakeProperty({ id: 'prop1' })],
        floors: [fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' })],
        units: [fakeUnit({ id: 'unit1', propertyId: 'prop1', floorId: 'floor1', label: '101', bhkType: '2 BHK' })],
        tenancies: [fakeTenancy({ id: 't1', unitId: 'unit1', status: 'active', tenantName: 'Rahul', tenantPhone: '+919876543210' })],
      });
      const { renderer } = renderAccordion('prop1');
      pressByText(renderer, 'Ground Floor');
      const text = allText(renderer);
      expect(text).toContain('101 · 2 BHK');
      expect(text).toContain('Rahul\n+91 98765 43210');
    });

    it('wraps a long tenant name without pushing it off the row — the phone number still gets its own line', () => {
      const longName = 'Venkatasubramaniam Narasimhachariyar';
      installFakeFirestore({
        properties: [fakeProperty({ id: 'prop1' })],
        floors: [fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' })],
        units: [fakeUnit({ id: 'unit1', propertyId: 'prop1', floorId: 'floor1', label: '101' })],
        tenancies: [fakeTenancy({ id: 't1', unitId: 'unit1', status: 'active', tenantName: longName, tenantPhone: '+919876543210' })],
      });
      const { renderer } = renderAccordion('prop1');
      pressByText(renderer, 'Ground Floor');
      const text = allText(renderer);
      expect(text).toContain(`${longName}\n+91 98765 43210`);
      // The unit's own label must never be truncated by a long tenant name —
      // they're different ThemedText nodes (title vs subtitle), not one
      // shared line.
      expect(text).toContain('101 |');
    });

    it('treats a unit referenced only by an ENDED tenancy as vacant', () => {
      installFakeFirestore({
        properties: [fakeProperty({ id: 'prop1' })],
        floors: [fakeFloor({ id: 'floor1', propertyId: 'prop1', label: 'Ground Floor' })],
        units: [fakeUnit({ id: 'unit1', propertyId: 'prop1', floorId: 'floor1', label: '101' })],
        tenancies: [fakeTenancy({ id: 't1', unitId: 'unit1', status: 'ended' })],
      });
      const { renderer, navigation } = renderAccordion('prop1');
      pressByText(renderer, 'Ground Floor');

      expect(badgeLabels(renderer)).toContain('Vacant');
      pressByText(renderer, '101');
      expect(navigation.navigate).toHaveBeenCalledWith('AddTenant', { unitId: 'unit1' });
    });

    it('ends the expanded unit list with "Add unit", navigating to AddUnit with propertyId and floorId', () => {
      seed();
      const { renderer, navigation } = renderAccordion('prop1');
      pressByText(renderer, 'Ground Floor');

      pressByText(renderer, 'Add unit');
      expect(navigation.navigate).toHaveBeenCalledWith('AddUnit', { propertyId: 'prop1', floorId: 'floor1' });
    });

    it('offers "+ Add floor" below the floor list too, not just when there are none yet', () => {
      seed();
      const { renderer, navigation } = renderAccordion('prop1');

      pressByText(renderer, '+ Add floor');
      expect(navigation.navigate).toHaveBeenCalledWith('AddFloor', { propertyId: 'prop1' });
    });
  });
});
