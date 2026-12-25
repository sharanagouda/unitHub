import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, Linking, Share } from 'react-native';
import { onSnapshot } from '@react-native-firebase/firestore';
import { addMonthsToKey, firstOfMonth, todayIST, toPeriodKey } from '@domain/dates';
import { collectingPeriodKey } from '@domain/rent/collection';
import { Badge } from '@ui/components/Badge';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeFloor, fakePayment, fakeRentPeriod, fakeRepair, fakeTenancy, fakeUnit, fakeUser } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { TenantHomeScreen } from '../TenantHomeScreen';

type Nav = Parameters<typeof TenantHomeScreen>[0]['navigation'];

// The month being collected under the default setting (arrears = last month).
const THIS_MONTH = collectingPeriodKey(todayIST());

function renderTenantHome() {
  const navigate = jest.fn();
  const navigation = { navigate } as unknown as Nav;
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <TenantHomeScreen navigation={navigation} uid="tenant1" />
      </TestProviders>,
    );
  });
  return { renderer, navigate };
}

function pressByText(renderer: ReactTestRenderer, text: string) {
  const node = renderer.root.find(
    (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === text),
  );
  act(() => {
    (node.props as { onPress: () => void }).onPress();
  });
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

describe('TenantHomeScreen', () => {
  it('shows a loading state before any snapshot arrives', () => {
    jest.mocked(onSnapshot).mockImplementation(() => () => {});
    const { renderer } = renderTenantHome();
    expect(allText(renderer)).toContain('Loading your tenancies');
  });

  it('shows an "I have a code" action when there is no tenancy at all', () => {
    installFakeFirestore({ tenancies: [] });
    const { renderer } = renderTenantHome();
    expect(allText(renderer)).toContain('No rental linked yet.');
    expect(allText(renderer)).toContain('I have a code');
  });

  it('navigates to RedeemCode when "I have a code" is pressed', () => {
    installFakeFirestore({ tenancies: [] });
    const { renderer, navigate } = renderTenantHome();
    pressByText(renderer, 'I have a code');
    expect(navigate).toHaveBeenCalledWith('RedeemCode');
  });

  it('no "link" button while a rental is active — one current rental at a time', () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul' })] });
    const { renderer } = renderTenantHome();
    expect(allText(renderer)).not.toContain('Link your new rental');
  });

  it('after moving out, offers to link the new rental', () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul', status: 'ended' })] });
    const { renderer, navigate } = renderTenantHome();
    pressByText(renderer, 'Link your new rental');
    expect(navigate).toHaveBeenCalledWith('RedeemCode');
  });

  it('shows a summary card — name, rent and move-in date — for a single tenancy', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy({ id: 't1', tenantName: 'Rahul', rentRevisions: [{ effectiveFrom: '2026-03-12', rentPaise: 1_800_000 }] })],
    });
    const { renderer } = renderTenantHome();
    const text = allText(renderer);
    expect(text).toContain('Rahul');
    expect(text).toContain('₹18,000/month');
    expect(text).toContain('Moved in 12 Mar 2026');
  });

  it('shows one summary card per tenancy when the same phone claimed two units', () => {
    installFakeFirestore({
      tenancies: [
        fakeTenancy({ id: 't1', tenantName: 'Rahul (Flat 2B)' }),
        fakeTenancy({ id: 't2', tenantName: 'Rahul (Flat 3A)' }),
      ],
    });
    const { renderer } = renderTenantHome();
    const text = allText(renderer);
    expect(text).toContain('Rahul (Flat 2B)');
    expect(text).toContain('Rahul (Flat 3A)');
  });

  it("only ever shows this signed-in tenant's own tenancies — current or previous, never another tenant's", () => {
    installFakeFirestore({
      tenancies: [
        fakeTenancy({ id: 't-own-active', tenantUserId: 'tenant1', tenantName: 'Rahul', status: 'active' }),
        fakeTenancy({ id: 't-own-ended', tenantUserId: 'tenant1', tenantName: 'Rahul', status: 'ended' }),
        // A different tenant entirely — tenanciesByTenant's own `where('tenantUserId', '==', uid)`
        // equality, mirrored by firestore.rules' isTenantOf(), means this can
        // never reach tenant1's screen even if it were somehow in the same fake db.
        fakeTenancy({ id: 't-other', tenantUserId: 'tenant2', tenantName: 'Someone Else', status: 'active' }),
      ],
    });
    const { renderer } = renderTenantHome();
    expect(allText(renderer)).not.toContain('Someone Else');
  });

  it('shows the active tenancy before an ended one, regardless of query order', () => {
    installFakeFirestore({
      tenancies: [
        fakeTenancy({ id: 't-ended', tenantName: 'Rahul', status: 'ended', moveInDate: '2026-01-01' }),
        fakeTenancy({ id: 't-active', tenantName: 'Rahul', status: 'active', moveInDate: '2026-06-12' }),
      ],
    });
    const { renderer } = renderTenantHome();
    const text = allText(renderer);
    expect(text.indexOf('Moved in 12 Jun 2026')).toBeLessThan(text.indexOf('Moved in 1 Jan 2026'));
  });

  it('"Rent History" opens the ledger and "Documents" the documents the owner added', () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', tenantName: 'Rahul' })] });
    const { renderer, navigate } = renderTenantHome();

    pressByText(renderer, 'Rent History');
    expect(navigate).toHaveBeenCalledWith('Ledger', { tenancyId: 't1' });

    navigate.mockClear();
    pressByText(renderer, 'Documents');
    expect(navigate).toHaveBeenCalledWith('TenantDocuments', { tenancyId: 't1', ownerId: 'owner1' });
  });

  it('no Documents tile on an ended tenancy — they are deleted at move-out', () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', status: 'ended' })] });
    const { renderer } = renderTenantHome();
    expect(allText(renderer)).not.toContain('Documents');
  });

  describe('notices from the owner', () => {
    const ts = (d: Date) => ({ toDate: () => d });
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

    it("shows recent notices sent to this tenant, newest first, and not another tenant's or an old one", () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1' })],
        notices: [
          { id: 'n1', ownerId: 'owner1', propertyId: 'p1', message: 'Pest control Saturday', tenantUserIds: ['tenant1'], createdAt: ts(daysAgo(3)) },
          { id: 'n2', ownerId: 'owner1', propertyId: 'p1', message: 'Water off Tuesday', tenantUserIds: ['tenant1', 'x'], createdAt: ts(daysAgo(1)) },
          { id: 'n3', ownerId: 'owner1', propertyId: 'p1', message: 'Not for you', tenantUserIds: ['tenant2'], createdAt: ts(daysAgo(1)) },
          { id: 'n4', ownerId: 'owner1', propertyId: 'p1', message: 'Last season', tenantUserIds: ['tenant1'], createdAt: ts(daysAgo(40)) },
        ],
      });
      const { renderer } = renderTenantHome();
      const text = allText(renderer);
      expect(text).toContain('📢 Notices');
      expect(text.indexOf('Water off Tuesday')).toBeLessThan(text.indexOf('Pest control Saturday'));
      expect(text).not.toContain('Not for you');
      expect(text).not.toContain('Last season');
    });

    it('shows no notices card when there are none', () => {
      installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1' })], notices: [] });
      const { renderer } = renderTenantHome();
      expect(allText(renderer)).not.toContain('Notices');
    });

    it('hides notices once the tenant has moved out', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', status: 'ended' })],
        notices: [{ id: 'n1', ownerId: 'owner1', propertyId: 'p1', message: 'Water off', tenantUserIds: ['tenant1'], createdAt: ts(daysAgo(1)) }],
      });
      const { renderer } = renderTenantHome();
      expect(allText(renderer)).not.toContain('Water off');
    });
  });

  describe('owner contact', () => {
    function pressPhone(renderer: ReactTestRenderer, text: string) {
      const node = renderer.root.find(
        (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === text),
      );
      act(() => {
        (node.props as { onPress: () => void }).onPress();
      });
    }

    it("shows the owner's name and phone, labeled \"Owner\", on an active tenancy", () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', status: 'active' })],
        users: [fakeUser({ id: 'owner1', name: 'Suresh Kumar', phone: '+919000000001' })],
      });
      const { renderer } = renderTenantHome();
      const text = allText(renderer);
      expect(text).toContain('Owner');
      expect(text).toContain('Suresh Kumar · +919000000001');
    });

    it("shows the owner's name and phone from the tenancy's copy — tenants can't read the owner's profile (DECISIONS #30)", () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', ownerName: 'Suresh Kumar', ownerPhone: '+919000000001' })],
      });
      expect(allText(renderTenantHome().renderer)).toContain('Suresh Kumar · +919000000001');
    });

    it('labels it "Previous owner" once the tenancy has ended', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', status: 'ended' })],
        users: [fakeUser({ id: 'owner1', name: 'Suresh Kumar' })],
      });
      const { renderer } = renderTenantHome();
      expect(allText(renderer)).toContain('Previous owner');
    });

    it('offers Call and Share when the owner\'s contact line is tapped', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1' })],
        users: [fakeUser({ id: 'owner1', name: 'Suresh Kumar', phone: '+919000000001' })],
      });
      const { renderer } = renderTenantHome();

      const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
      const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
        buttons?.find(b => b.text === 'Call')?.onPress?.();
      });
      pressPhone(renderer, 'Suresh Kumar · +919000000001');
      expect(alert).toHaveBeenCalled();
      expect(openURL).toHaveBeenCalledWith('tel:+919000000001');
    });

    it('omits the owner-contact line until the owner\'s user doc has loaded', () => {
      installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1' })], users: [] });
      const { renderer } = renderTenantHome();
      expect(allText(renderer)).not.toContain('Owner');
    });
  });

  describe('floor + BHK', () => {
    it("shows the unit's floor and BHK type once both load", () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', unitId: 'unit1' })],
        units: [fakeUnit({ id: 'unit1', floorId: 'floor1', bhkType: '2 BHK' })],
        floors: [fakeFloor({ id: 'floor1', label: 'First Floor' })],
      });
      const { renderer } = renderTenantHome();
      expect(allText(renderer)).toContain('First Floor • 2 BHK');
    });

    it('omits the line gracefully when the unit has no BHK type recorded', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', unitId: 'unit1' })],
        units: [fakeUnit({ id: 'unit1', floorId: 'floor1' })],
        floors: [fakeFloor({ id: 'floor1', label: 'First Floor' })],
      });
      const { renderer } = renderTenantHome();
      expect(allText(renderer)).toContain('First Floor');
      expect(allText(renderer)).not.toContain('First Floor •');
    });

    it('omits the line entirely when the unit/floor docs haven’t loaded', () => {
      installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', unitId: 'unit1' })] });
      const { renderer } = renderTenantHome();
      expect(allText(renderer)).not.toContain('•');
    });
  });

  describe('Maintenance', () => {
    it('shows the most recent repair for that tenancy, with its status badge', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantUserId: 'tenant1', status: 'active' })],
        repairs: [
          fakeRepair({
            id: 'r1',
            tenancyId: 't1',
            tenantUserId: 'tenant1',
            title: 'Old issue',
            status: 'completed',
            reportedAt: { toDate: () => new Date('2026-09-01') },
          }),
          fakeRepair({
            id: 'r2',
            tenancyId: 't1',
            tenantUserId: 'tenant1',
            title: 'Bathroom Tap',
            status: 'open',
            reportedAt: { toDate: () => new Date('2026-10-20') },
          }),
        ],
      });
      const { renderer } = renderTenantHome();
      const text = allText(renderer);
      expect(text).toContain('Bathroom Tap');
      expect(text).not.toContain('Old issue');
      expect(badgeLabels(renderer)).toContain('Open');
    });

    it('shows the Maintenance heading with no repair line and no status badge when none have been reported', () => {
      installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', status: 'active' })], repairs: [] });
      const { renderer } = renderTenantHome();
      expect(allText(renderer)).toContain('Maintenance');
      expect(badgeLabels(renderer)).not.toContain('Open');
      expect(badgeLabels(renderer)).not.toContain('Completed');
    });

    it('"Report New Issue" crosses to the Issues tab’s ReportIssue route with this tenancy’s id', () => {
      installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', status: 'active' })] });
      const { renderer, navigate } = renderTenantHome();
      pressByText(renderer, 'Report New Issue');
      expect(navigate).toHaveBeenCalledWith('Issues', { screen: 'ReportIssue', params: { tenancyId: 't1' } });
    });

    it('offers no Maintenance section at all on an ended tenancy', () => {
      installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', status: 'ended' })] });
      const { renderer } = renderTenantHome();
      expect(allText(renderer)).not.toContain('Maintenance');
      expect(allText(renderer)).not.toContain('Report New Issue');
    });
  });

  // Same fix as the owner's RentListScreen: status is computed live from
  // actual payments (@domain/rent/status.ts), not trusted off the period
  // doc's own stored `status` field, so the tenant's home screen can never
  // disagree with what the Ledger itself shows.
  describe('this month’s status', () => {
    it('shows a Pending badge, the full amount owed, and the next due date when nothing has been paid yet', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantUserId: 'tenant1', tenantName: 'Rahul' })],
        rentPeriods: [
          fakeRentPeriod({
            id: 'p1',
            tenancyId: 't1',
            tenantUserId: 'tenant1',
            key: THIS_MONTH,
            expectedPaise: 1_800_000,
            dueDate: '2026-10-05',
          }),
        ],
      });
      const { renderer } = renderTenantHome();
      expect(badgeLabels(renderer)).toContain('Pending');
      expect(allText(renderer)).toContain('₹18,000 pending');
      // Collected after the month (the default): October's rent falls due in November.
      expect(allText(renderer)).toContain('Next due 5 Nov 2026');
    });

    it('offers "Pay by UPI" when the owner added a UPI ID, opening a upi:// link for what is owed (DECISIONS #30)', () => {
      const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
      installFakeFirestore({
        tenancies: [
          fakeTenancy({ id: 't1', tenantUserId: 'tenant1', tenantName: 'Rahul', ownerName: 'Suresh', ownerUpiId: 'suresh@ybl' }),
        ],
        rentPeriods: [
          fakeRentPeriod({ id: 'p1', tenancyId: 't1', tenantUserId: 'tenant1', key: THIS_MONTH, expectedPaise: 1_800_000 }),
        ],
      });
      const { renderer } = renderTenantHome();
      // Every month fallen due since move-in, not just this one: none has a payment here.
      const pay = renderer.root.findAllByType(ThemedButton).find(b => /^Pay ₹[\d,]+ by UPI$/.test(b.props.title));
      expect(pay).toBeDefined();
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      act(() => pay!.props.onPress());
      // First a confirmation naming who gets paid, then the UPI app.
      const [title, message, buttons] = alert.mock.calls.at(-1)!;
      expect(title).toBe(`Pay ${pay!.props.title.replace(/^Pay | by UPI$/g, '')}?`);
      expect(message).toMatch(/^Owner: Suresh\nUPI ID: suresh@ybl\nFor: Rent \w+ \d{4}$/);
      expect(openURL).not.toHaveBeenCalled();
      act(() => buttons!.find(b => b.text === 'Open UPI app')!.onPress!());
      const amount = (pay!.props.title as string).replace(/[^\d]/g, '');
      expect(openURL).toHaveBeenCalledWith(
        expect.stringMatching(new RegExp(`^upi://pay\\?pa=suresh%40ybl&pn=Suresh&am=${amount}\\.00&cu=INR&tn=Rent%20`)),
      );
      expect(Number(amount)).toBeGreaterThanOrEqual(18000);
    });

    it('has no "Pay by UPI" without a UPI ID', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantUserId: 'tenant1', tenantName: 'Rahul' })],
        rentPeriods: [
          fakeRentPeriod({ id: 'p1', tenancyId: 't1', tenantUserId: 'tenant1', key: THIS_MONTH, expectedPaise: 1_800_000 }),
        ],
      });
      expect(allText(renderTenantHome().renderer)).not.toContain('by UPI');
    });

    it('shows a "Paid ✓" badge, no pending amount, and no next-due line once fully paid', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantUserId: 'tenant1', tenantName: 'Rahul' })],
        rentPeriods: [
          fakeRentPeriod({ id: 'p1', tenancyId: 't1', tenantUserId: 'tenant1', key: THIS_MONTH, expectedPaise: 1_800_000 }),
        ],
        rentPayments: [
          fakePayment({
            id: 'pay1',
            tenancyId: 't1',
            tenantUserId: 'tenant1',
            amountPaise: 1_800_000,
            paidOn: '2026-10-05',
            allocations: [{ rentPeriodId: 'p1', amountPaise: 1_800_000 }],
          }),
        ],
      });
      const { renderer } = renderTenantHome();
      expect(badgeLabels(renderer)).toContain('Paid ✓');
      expect(allText(renderer)).not.toContain('pending');
      expect(allText(renderer)).not.toContain('Next due');
      expect(allText(renderer)).toContain('Last paid 5 Oct 2026');
    });

    it('reflects a payment recorded after the period document was created, never a stale stored status', () => {
      // The period fixture's own stored status/paidPaise fields say
      // "pending" — a payment covering it must still show Paid.
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', tenantUserId: 'tenant1', tenantName: 'Rahul' })],
        rentPeriods: [
          fakeRentPeriod({
            id: 'p1',
            tenancyId: 't1',
            tenantUserId: 'tenant1',
            key: THIS_MONTH,
            expectedPaise: 1_800_000,
            status: 'pending',
            paidPaise: 0,
          }),
        ],
        rentPayments: [
          fakePayment({
            id: 'pay1',
            tenancyId: 't1',
            tenantUserId: 'tenant1',
            amountPaise: 1_800_000,
            allocations: [{ rentPeriodId: 'p1', amountPaise: 1_800_000 }],
          }),
        ],
      });
      const { renderer } = renderTenantHome();
      expect(badgeLabels(renderer)).toContain('Paid ✓');
      expect(badgeLabels(renderer)).not.toContain('Pending');
    });

    it('shows no status badge or pending amount when there is no current-month period yet', () => {
      installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1', tenantUserId: 'tenant1', tenantName: 'Rahul' })] });
      const { renderer } = renderTenantHome();
      expect(badgeLabels(renderer)).toEqual([]);
      expect(allText(renderer)).not.toContain('pending');
    });
  });

  describe('on-time record', () => {
    // Moved in three months ago, each month paid on its first day: under
    // the default collection (after the month), the three finished months
    // are all on time and the current one isn't due yet.
    function setup() {
      const thisMonth = toPeriodKey(todayIST());
      const months = [-3, -2, -1].map(n => addMonthsToKey(thisMonth, n));
      installFakeFirestore({
        tenancies: [
          fakeTenancy({
            id: 't1',
            tenantName: 'Rahul',
            moveInDate: firstOfMonth(months[0]!),
            rentRevisions: [{ effectiveFrom: firstOfMonth(months[0]!), rentPaise: 1_800_000 }],
          }),
        ],
        rentPeriods: [],
        rentPayments: months.map(key =>
          fakePayment({
            id: `p_${key}`,
            paidOn: firstOfMonth(key),
            allocations: [{ rentPeriodId: `t1_${key}`, amountPaise: 1_800_000 }],
          }),
        ),
        users: [fakeUser({ id: 'owner1', name: 'Anil' })],
      });
    }

    it('shows how many months were paid on time', () => {
      setup();
      const { renderer } = renderTenantHome();
      expect(allText(renderer)).toContain('🔥 3 of 3 months paid on time · 3 in a row');
    });

    it('shares the record as a rent reference', () => {
      setup();
      const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
      const { renderer } = renderTenantHome();
      pressByText(renderer, 'Share');
      const message = shareSpy.mock.calls.at(-1)?.[0] as { message: string };
      expect(message.message).toContain('Rent record: Rahul');
      expect(message.message).toContain('landlord Anil');
      expect(message.message).toContain('Paid on time: 3 of 3 months');
    });
  });
});
