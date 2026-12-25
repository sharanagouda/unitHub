import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, Linking, Share } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { getAuth } from '@react-native-firebase/auth';
import { onSnapshot, updateDoc, where, writeBatch } from '@react-native-firebase/firestore';
import { generatePDF } from 'react-native-html-to-pdf';
import RNShare from 'react-native-share';
import { formatIndianPhone } from '@lib/authErrors';
import { Badge } from '@ui/components/Badge';
import { Icon } from '@ui/components/Icon';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeMeter, fakePayment, fakeProperty, fakeRentPeriod, fakeTenancy, fakeUnit, fakeUser } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { dueSummary, LedgerScreen, LedgerView } from '../LedgerScreen';
import type { PeriodLedgerRow } from '@domain/types';
import type { CalendarDate } from '@domain/dates';

function renderLedger(tenancyId: string): ReactTestRenderer {
  const route = { params: { tenancyId } };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <LedgerScreen route={route} />
      </TestProviders>,
    );
  });
  return renderer;
}

function renderLedgerView(
  tenancyId: string,
  onMoveOut?: () => void,
  onEditTenant?: () => void,
  onAddRentChange?: () => void,
  onVoidPayment?: (paymentId: string) => void,
): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <LedgerView
          tenancyId={tenancyId}
          {...(onMoveOut ? { onMoveOut } : {})}
          {...(onEditTenant ? { onEditTenant } : {})}
          {...(onAddRentChange ? { onAddRentChange } : {})}
          {...(onVoidPayment ? { onVoidPayment } : {})}
        />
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

function badgeLabels(renderer: ReactTestRenderer): string[] {
  return renderer.root.findAllByType(Badge).map(b => b.props.label as string);
}

// One shared object: authInstance() caches the first getAuth() result, so
// tests switch the signed-in user by mutating it rather than re-mocking.
const fakeAuth = { currentUser: { uid: 'owner1' } as { uid: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

describe('LedgerScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'owner1' };
  });

  function findShareReceiptButton(renderer: ReactTestRenderer): ReactTestInstance {
    return renderer.root.find(
      (node: ReactTestInstance) =>
        typeof node.props.onPress === 'function' && node.findAllByType(Icon).some(i => i.props.name === 'share'),
    );
  }

  // The row's own onPress is passed the raw E.164 phone (what Call/Copy/
  // Share need), but the visible text is now formatted for display — see
  // LedgerScreen's own InfoRow usage — so the row has to be found by that
  // formatted text, not the raw string passed in here.
  function pressPhone(renderer: ReactTestRenderer, phone: string): void {
    const formatted = formatIndianPhone(phone);
    const node = renderer.root.find(
      (n: ReactTestInstance) =>
        typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === formatted),
    );
    act(() => {
      (node.props as { onPress: () => void }).onPress();
    });
  }

  it('shows a loading state before any snapshot arrives', () => {
    jest.mocked(onSnapshot).mockImplementation(() => () => {});
    const renderer = renderLedger('t1');
    expect(allText(renderer)).toContain('Loading ledger');
  });

  it('shows an empty state when the tenancy has no rent periods yet', () => {
    installFakeFirestore({ tenancies: [fakeTenancy()], rentPeriods: [], rentPayments: [] });
    const renderer = renderLedger('t1');
    expect(allText(renderer)).toContain('No rent due yet');
  });

  it('resolves past "Loading ledger…" once tenancy+periods settle, even if payments is still pending', () => {
    // Regression test: the loading gate used to include paymentsLoading too,
    // which meant a still-pending payments listener left the screen stuck
    // on "Loading ledger…" forever, even after tenancy and periods had
    // already resolved — exactly what a tenant opening their own ledger for
    // the first time could hit (same class of bug as FloorsAccordion's own
    // fix). installFakeFirestore resolves every query in the same tick, so
    // this needs its own onSnapshot mock that leaves rentPayments pending.
    jest.mocked(onSnapshot).mockImplementation((ref: unknown, ...rest: unknown[]) => {
      const r = ref as { path: string; type: string };
      const next = rest.find(a => typeof a === 'function') as (snapshot: unknown) => void;
      if (r.type === 'document' && r.path === 'tenancies/t1') {
        next({ exists: () => true, data: () => fakeTenancy(), metadata: { fromCache: false } });
      } else if (r.path === 'rentPeriods') {
        next({ docs: [], metadata: { fromCache: false } });
      }
      // rentPayments: never call next — simulates a still-pending listener.
      return () => {};
    });
    const renderer = renderLedger('t1');
    expect(allText(renderer)).toContain('No rent due yet');
    expect(allText(renderer)).not.toContain('Loading ledger');
  });

  it('badges a fully pending period', () => {
    installFakeFirestore({ tenancies: [fakeTenancy()], rentPeriods: [fakeRentPeriod()], rentPayments: [] });
    const renderer = renderLedger('t1');
    expect(badgeLabels(renderer)).toContain('Pending');
  });

  it('badges a fully paid period', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [fakeRentPeriod()],
      rentPayments: [fakePayment()],
    });
    const renderer = renderLedger('t1');
    expect(badgeLabels(renderer)).toContain('Paid');
  });

  it('shows when the tenant paid on a fully paid period', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [fakeRentPeriod()],
      rentPayments: [fakePayment({ paidOn: '2026-03-05' })],
    });
    const renderer = renderLedger('t1');
    expect(allText(renderer)).toContain('Paid 5 Mar 2026');
  });

  it('shows the most recent paid date when a period has multiple payments', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [fakeRentPeriod()],
      rentPayments: [
        fakePayment({
          id: 'p1',
          paidOn: '2026-03-05',
          amountPaise: 900_000,
          allocations: [{ rentPeriodId: 't1_2026-03', amountPaise: 900_000 }],
        }),
        fakePayment({
          id: 'p2',
          paidOn: '2026-03-20',
          amountPaise: 900_000,
          allocations: [{ rentPeriodId: 't1_2026-03', amountPaise: 900_000 }],
        }),
      ],
    });
    const renderer = renderLedger('t1');
    expect(allText(renderer)).toContain('Paid 20 Mar 2026');
    expect(allText(renderer)).not.toContain('Paid 5 Mar 2026');
  });

  it('shows no paid date on a fully pending period', () => {
    installFakeFirestore({ tenancies: [fakeTenancy()], rentPeriods: [fakeRentPeriod()], rentPayments: [] });
    const renderer = renderLedger('t1');
    // Not a plain `.not.toContain('Paid ')` on the joined allText() string —
    // the info card's own "Paid" totals-row label sits right before the
    // ' | ' join separator, which would false-positive on that substring.
    const texts = renderer.root
      .findAllByType(ThemedText)
      .map(n => (typeof n.props.children === 'string' ? n.props.children : ''));
    expect(texts.some(t => /^Paid \d/.test(t))).toBe(false);
  });

  it('badges a partially paid period and shows the pending remainder', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [fakeRentPeriod()],
      rentPayments: [
        fakePayment({ amountPaise: 1_000_000, allocations: [{ rentPeriodId: 't1_2026-03', amountPaise: 1_000_000 }] }),
      ],
    });
    const renderer = renderLedger('t1');
    expect(badgeLabels(renderer)).toContain('Partial');
    expect(allText(renderer)).toContain('₹8,000');
  });

  it('shows a credit banner for an overpaid tenancy', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [fakeRentPeriod()],
      rentPayments: [
        fakePayment({ amountPaise: 2_000_000, allocations: [{ rentPeriodId: 't1_2026-03', amountPaise: 1_800_000 }] }),
      ],
    });
    const renderer = renderLedger('t1');
    expect(allText(renderer)).toContain('Paid ahead');
  });

  it('an advance paid before any month was due pays the month, and says so', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [fakeRentPeriod()],
      rentPayments: [fakePayment({ amountPaise: 1_000_000, paidOn: '2026-03-01', allocations: [] })],
    });
    const renderer = renderLedger('t1');
    expect(badgeLabels(renderer)).toContain('Partial');
    expect(allText(renderer)).toContain('₹10,000 from advance (paid 1 Mar 2026)');
    expect(allText(renderer)).not.toContain('Paid ahead');
  });

  it('summarizes a period paid partly cash and partly UPI', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [fakeRentPeriod()],
      rentPayments: [
        fakePayment({
          id: 'p-cash',
          method: 'cash',
          amountPaise: 1_000_000,
          allocations: [{ rentPeriodId: 't1_2026-03', amountPaise: 1_000_000 }],
        }),
        fakePayment({
          id: 'p-upi',
          method: 'upi',
          amountPaise: 800_000,
          allocations: [{ rentPeriodId: 't1_2026-03', amountPaise: 800_000 }],
        }),
      ],
    });
    const renderer = renderLedger('t1');
    expect(allText(renderer)).toContain('Cash + UPI');
  });

  it('orders the method summary by payment date, not by Firestore’s unordered query result order', () => {
    // rentPaymentsByTenancy has no orderBy, so a plain equality query's result
    // order isn't guaranteed — seed the later (UPI) payment FIRST to prove the
    // summary still reads "Cash + UPI" (paid-first) rather than whatever
    // order the fake query happens to return.
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [fakeRentPeriod()],
      rentPayments: [
        fakePayment({
          id: 'p-upi',
          method: 'upi',
          paidOn: '2026-03-20',
          amountPaise: 800_000,
          allocations: [{ rentPeriodId: 't1_2026-03', amountPaise: 800_000 }],
        }),
        fakePayment({
          id: 'p-cash',
          method: 'cash',
          paidOn: '2026-03-05',
          amountPaise: 1_000_000,
          allocations: [{ rentPeriodId: 't1_2026-03', amountPaise: 1_000_000 }],
        }),
      ],
    });
    const renderer = renderLedger('t1');
    expect(allText(renderer)).toContain('Cash + UPI');
    expect(allText(renderer)).not.toContain('UPI + Cash');
  });

  it('exports history as an Excel file through the share sheet', () => {
    installFakeFirestore({ tenancies: [fakeTenancy()], rentPeriods: [fakeRentPeriod()], rentPayments: [] });
    const renderer = renderLedger('t1');
    const exportButton = renderer.root.findAllByProps({ title: 'Export history' })[0];
    expect(exportButton).toBeDefined();
    act(() => {
      (exportButton?.props as { onPress: () => void }).onPress();
    });
    expect(RNShare.open).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: expect.stringContaining('rent-history'),
        url: expect.stringContaining('data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,'),
      }),
    );
  });

  it('shares the period as a rent receipt PDF', async () => {
    installFakeFirestore({
      tenancies: [fakeTenancy()],
      rentPeriods: [fakeRentPeriod()],
      rentPayments: [fakePayment()],
    });
    const renderer = renderLedger('t1');
    const pressable = findShareReceiptButton(renderer);
    expect(pressable).toBeDefined();
    await act(async () => {
      await (pressable.props as { onPress: () => Promise<void> }).onPress();
    });
    const html = jest.mocked(generatePDF).mock.calls.at(-1)?.[0]?.html ?? '';
    expect(html).toContain('RENT RECEIPT');
    expect(html).toContain('Receipt No: 1');
    expect(html).toContain('Received sum of INR Rs.');
    expect(RNShare.open).toHaveBeenCalledWith(
      expect.objectContaining({ url: expect.stringContaining('file://'), type: 'application/pdf' }),
    );
  });

  it('explains instead of sharing a receipt for a month with nothing paid', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    installFakeFirestore({ tenancies: [fakeTenancy()], rentPeriods: [fakeRentPeriod()], rentPayments: [] });
    jest.mocked(generatePDF).mockClear();
    const renderer = renderLedger('t1');
    const pressable = findShareReceiptButton(renderer);
    await act(async () => {
      await (pressable.props as { onPress: () => Promise<void> }).onPress();
    });
    expect(alertSpy).toHaveBeenCalledWith('No payment yet', expect.stringContaining('to share its rent receipt'));
    expect(generatePDF).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it("includes the owner's name and the property's address in the shared PDF once both load", async () => {
    installFakeFirestore({
      tenancies: [fakeTenancy({ ownerId: 'owner1', unitId: 'unit1' })],
      rentPeriods: [fakeRentPeriod()],
      rentPayments: [fakePayment()],
      units: [fakeUnit({ id: 'unit1', propertyId: 'prop1' })],
      properties: [fakeProperty({ id: 'prop1', addressLine: '12 MG Road', city: 'Bengaluru' })],
      users: [fakeUser({ id: 'owner1', name: 'Suresh Kumar' })],
    });
    const renderer = renderLedger('t1');
    const pressable = findShareReceiptButton(renderer);
    await act(async () => {
      await (pressable.props as { onPress: () => Promise<void> }).onPress();
    });
    const html = jest.mocked(generatePDF).mock.calls.at(-1)?.[0]?.html ?? '';
    expect(html).toContain('Suresh Kumar');
    expect(html).toContain('(Landlord)');
    expect(html).toContain('12 MG Road, Bengaluru');
  });

  it("prints the owner's PAN from their settings on the receipt", async () => {
    installFakeFirestore({
      tenancies: [fakeTenancy({ ownerId: 'owner1' })],
      rentPeriods: [fakeRentPeriod()],
      rentPayments: [fakePayment()],
      users: [fakeUser({ id: 'owner1', name: 'Suresh Kumar', pan: 'ABCDE1234F' })],
    });
    const renderer = renderLedger('t1');
    await act(async () => {
      await (findShareReceiptButton(renderer).props as { onPress: () => Promise<void> }).onPress();
    });
    const html = jest.mocked(generatePDF).mock.calls.at(-1)?.[0]?.html ?? '';
    expect(html).toContain('PAN: ABCDE1234F');
  });

  // Firestore rules aren't filters: a bare `tenancyId ==` query is denied for
  // everyone, so the ledger must also constrain on the field the rule checks.
  it("constrains the owner's period/payment queries by ownerId", () => {
    installFakeFirestore({ tenancies: [fakeTenancy()], rentPeriods: [fakeRentPeriod()], rentPayments: [] });
    jest.mocked(where).mockClear();
    renderLedger('t1');
    expect(where).toHaveBeenCalledWith('ownerId', '==', 'owner1');
    expect(where).not.toHaveBeenCalledWith('tenantUserId', '==', expect.anything());
  });

  it("constrains the tenant's period/payment queries by tenantUserId", () => {
    fakeAuth.currentUser = { uid: 'tenant1' };
    installFakeFirestore({ tenancies: [fakeTenancy()], rentPeriods: [fakeRentPeriod()], rentPayments: [] });
    jest.mocked(where).mockClear();
    const renderer = renderLedger('t1');
    expect(where).toHaveBeenCalledWith('tenantUserId', '==', 'tenant1');
    expect(where).not.toHaveBeenCalledWith('ownerId', '==', expect.anything());
    expect(allText(renderer)).toContain('Rahul');
  });

  it('fills in months the owner hasn’t opened yet for the tenant, so their pending matches the owner’s Home (DECISIONS #30)', () => {
    fakeAuth.currentUser = { uid: 'tenant1' };
    installFakeFirestore({ tenancies: [fakeTenancy({ tenantUserId: 'tenant1' })], rentPeriods: [], rentPayments: [] });
    const text = allText(renderLedger('t1'));
    expect(text).not.toContain('No rent due yet');
    expect(text).toContain('March 2026');
  });

  describe('info card', () => {
    it("shows the tenant's phone, move-in date and deposit paid", () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ tenantPhone: '+919876543210', moveInDate: '2026-03-12', depositPaise: 6_000_00 })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedger('t1');
      const text = allText(renderer);
      expect(text).toContain('+91 98765 43210');
      expect(text).toContain('12 Mar 2026');
      expect(text).toContain('₹6,000');
    });

    it("tapping the tenant's phone number shows their name and number with Call, Copy / Share and Cancel", () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ tenantName: 'Rahul Sharma', tenantPhone: '+919876543210' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedger('t1');

      const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
      const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

      pressPhone(renderer, '+919876543210');
      const [title, message, buttons = []] = alert.mock.calls[0] ?? [];
      expect(title).toBe('Rahul Sharma');
      expect(message).toBe('+91 98765 43210');
      // Android's Alert shows at most three buttons.
      expect(buttons.map(b => b.text)).toEqual(['Call', 'Copy / Share', 'Cancel']);

      buttons.find(b => b.text === 'Call')?.onPress?.();
      expect(openURL).toHaveBeenCalledWith('tel:+919876543210');

      buttons.find(b => b.text === 'Copy / Share')?.onPress?.();
      expect(Clipboard.setString).toHaveBeenCalledWith('Rahul Sharma\n+91 98765 43210');
      expect(share).toHaveBeenCalledWith({ message: 'Rahul Sharma\n+91 98765 43210' });
    });

    it("shows the unit's meter number once linked", () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ unitId: 'unit1' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
        units: [fakeUnit({ id: 'unit1', meterId: 'meter1' })],
        meters: [fakeMeter({ id: 'meter1', rrNumber: 'RR-999' })],
      });
      const renderer = renderLedger('t1');
      expect(allText(renderer)).toContain('RR-999');
    });

    it('omits the meter-number line when the unit has no meter', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ unitId: 'unit1' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
        units: [fakeUnit({ id: 'unit1', meterId: null })],
      });
      const renderer = renderLedger('t1');
      expect(allText(renderer)).not.toContain('Meter no.');
    });

    it('shows the current owner\'s name, phone and property address to the tenant on an active tenancy', () => {
      fakeAuth.currentUser = { uid: 'tenant1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', unitId: 'unit1', tenantUserId: 'tenant1', status: 'active' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
        units: [fakeUnit({ id: 'unit1', propertyId: 'prop1' })],
        properties: [fakeProperty({ id: 'prop1', addressLine: '12 MG Road', city: 'Bengaluru' })],
        users: [fakeUser({ id: 'owner1', name: 'Suresh Kumar', phone: '+919000000001' })],
      });
      const renderer = renderLedger('t1');
      const text = allText(renderer);
      expect(text).toContain('Owner');
      expect(text).toContain('Suresh Kumar');
      expect(text).toContain('+91 90000 00001');
      expect(text).toContain('12 MG Road, Bengaluru');

      const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
      jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
        buttons?.find(b => b.text === 'Call')?.onPress?.();
      });
      pressPhone(renderer, '+919000000001');
      expect(openURL).toHaveBeenCalledWith('tel:+919000000001');
    });

    it('labels it "Previous owner" once the tenancy has ended', () => {
      fakeAuth.currentUser = { uid: 'tenant1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', tenantUserId: 'tenant1', status: 'ended' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
        users: [fakeUser({ id: 'owner1', name: 'Suresh Kumar' })],
      });
      const renderer = renderLedger('t1');
      expect(allText(renderer)).toContain('Previous owner');
    });

    it('does not show the owner-details section to the owner viewing their own ledger', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', tenantUserId: 'tenant1' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
        users: [fakeUser({ id: 'owner1', name: 'Suresh Kumar' })],
      });
      const renderer = renderLedger('t1');
      expect(allText(renderer)).not.toContain('Suresh Kumar');
    });
  });

  describe('Move out tenant', () => {
    it('shows "Move out tenant" only for the owner on an active tenancy, when onMoveOut is given', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', status: 'active' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1', jest.fn());
      expect(allText(renderer)).toContain('Move out tenant');
    });

    it('hides "Move out tenant" when no onMoveOut callback is given', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', status: 'active' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1');
      expect(allText(renderer)).not.toContain('Move out tenant');
    });

    it('hides "Move out tenant" for a tenant viewer, even with onMoveOut given', () => {
      fakeAuth.currentUser = { uid: 'tenant1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', tenantUserId: 'tenant1', status: 'active' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1', jest.fn());
      expect(allText(renderer)).not.toContain('Move out tenant');
    });

    it('hides "Move out tenant" once the tenancy has already ended', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', status: 'ended' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1', jest.fn());
      expect(allText(renderer)).not.toContain('Move out tenant');
    });

    it('calls onMoveOut when pressed', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', status: 'active' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const onMoveOut = jest.fn();
      const renderer = renderLedgerView('t1', onMoveOut);

      const button = renderer.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === 'Move out tenant'),
      );
      act(() => {
        (button.props as { onPress: () => void }).onPress();
      });
      expect(onMoveOut).toHaveBeenCalled();
    });
  });

  describe('edit tenant', () => {
    function findEditIcon(renderer: ReactTestRenderer): ReactTestInstance | undefined {
      return renderer.root.findAll(
        (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(Icon).some(i => i.props.name === 'edit'),
      )[0];
    }

    it('shows an edit icon for the owner, when onEditTenant is given', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1', undefined, jest.fn());
      expect(findEditIcon(renderer)).toBeDefined();
    });

    it('hides the edit icon when no onEditTenant callback is given', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1');
      expect(findEditIcon(renderer)).toBeUndefined();
    });

    it('hides the edit icon for a tenant viewer, even with onEditTenant given', () => {
      fakeAuth.currentUser = { uid: 'tenant1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', tenantUserId: 'tenant1' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1', undefined, jest.fn());
      expect(findEditIcon(renderer)).toBeUndefined();
    });

    it('calls onEditTenant when pressed', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const onEditTenant = jest.fn();
      const renderer = renderLedgerView('t1', undefined, onEditTenant);
      act(() => {
        (findEditIcon(renderer)?.props as { onPress: () => void }).onPress();
      });
      expect(onEditTenant).toHaveBeenCalled();
    });
  });

  describe('rent history', () => {
    it('shows just the amount and date for a tenancy with a single revision', () => {
      installFakeFirestore({
        tenancies: [
          fakeTenancy({
            ownerId: 'owner1',
            moveInDate: '2026-03-12',
            rentRevisions: [{ effectiveFrom: '2026-03-12', rentPaise: 1_800_000 }],
          }),
        ],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1');
      expect(allText(renderer)).toContain('₹18,000 from 12 Mar 2026');
    });

    it('shows the percentage change and effective date for a later revision', () => {
      installFakeFirestore({
        tenancies: [
          fakeTenancy({
            ownerId: 'owner1',
            moveInDate: '2026-01-01',
            rentRevisions: [
              { effectiveFrom: '2026-01-01', rentPaise: 1_800_000 },
              { effectiveFrom: '2027-04-01', rentPaise: 1_900_000 },
            ],
          }),
        ],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1');
      expect(allText(renderer)).toContain('₹18,000 → ₹19,000 (+5.6%) from 1 Apr 2027');
    });

    it('shows "Change rent" only for the owner on an active tenancy, when onAddRentChange is given', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', status: 'active' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1', undefined, undefined, jest.fn());
      expect(allText(renderer)).toContain('Change rent');
    });

    it('hides "Change rent" once the tenancy has ended', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', status: 'ended' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1', undefined, undefined, jest.fn());
      expect(allText(renderer)).not.toContain('Change rent');
    });

    it('calls onAddRentChange when pressed', () => {
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', status: 'active' })],
        rentPeriods: [fakeRentPeriod()],
        rentPayments: [],
      });
      const onAddRentChange = jest.fn();
      const renderer = renderLedgerView('t1', undefined, undefined, onAddRentChange);
      const button = renderer.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === 'Change rent'),
      );
      act(() => {
        (button.props as { onPress: () => void }).onPress();
      });
      expect(onAddRentChange).toHaveBeenCalled();
    });
  });

  describe('voiding a payment', () => {
    function pressPaymentsLink(renderer: ReactTestRenderer) {
      const node = renderer.root.find(
        (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === 'Payments'),
      );
      act(() => {
        (node.props as { onPress: () => void }).onPress();
      });
    }

    it('hides the "Payments" link on a period with no payments at all', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1' })],
        rentPeriods: [fakeRentPeriod({ id: 'p1' })],
        rentPayments: [],
      });
      const renderer = renderLedgerView('t1');
      expect(allText(renderer)).not.toContain('Payments');
    });

    it('hides the "Payments" link for a tenant viewer, even with payments present', () => {
      fakeAuth.currentUser = { uid: 'tenant1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', tenantUserId: 'tenant1' })],
        rentPeriods: [fakeRentPeriod({ id: 'p1' })],
        rentPayments: [fakePayment({ id: 'pay1', tenancyId: 't1', allocations: [{ rentPeriodId: 'p1', amountPaise: 1_800_000 }] })],
      });
      const renderer = renderLedgerView('t1');
      expect(allText(renderer)).not.toContain('Payments');
    });

    it('lists a period\'s payments, calling onVoidPayment with the picked one', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1' })],
        rentPeriods: [fakeRentPeriod({ id: 'p1' })],
        rentPayments: [
          fakePayment({
            id: 'pay1',
            tenancyId: 't1',
            amountPaise: 1_800_000,
            paidOn: '2026-10-05',
            method: 'cash',
            allocations: [{ rentPeriodId: 'p1', amountPaise: 1_800_000 }],
          }),
        ],
      });
      const onVoidPayment = jest.fn();
      const renderer = renderLedgerView('t1', undefined, undefined, undefined, onVoidPayment);
      expect(allText(renderer)).toContain('Payments');

      const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
        buttons?.find(b => b.text === '₹18,000 · Cash · 5 Oct 2026')?.onPress?.();
      });
      pressPaymentsLink(renderer);
      expect(alert).toHaveBeenCalled();
      expect(onVoidPayment).toHaveBeenCalledWith('pay1');
    });

    it('shows a voided payment as non-actionable, marked "(Voided)"', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1' })],
        rentPeriods: [fakeRentPeriod({ id: 'p1' })],
        rentPayments: [
          fakePayment({
            id: 'pay1',
            tenancyId: 't1',
            amountPaise: 1_800_000,
            paidOn: '2026-10-05',
            method: 'cash',
            allocations: [{ rentPeriodId: 'p1', amountPaise: 1_800_000 }],
            voided: true,
          }),
        ],
      });
      const onVoidPayment = jest.fn();
      const renderer = renderLedgerView('t1', undefined, undefined, undefined, onVoidPayment);

      const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
        const button = buttons?.find(b => b.text === '(Voided) ₹18,000 · Cash · 5 Oct 2026');
        expect(button?.onPress).toBeUndefined();
      });
      pressPaymentsLink(renderer);
      expect(alert).toHaveBeenCalled();
      expect(onVoidPayment).not.toHaveBeenCalled();
    });
  });

  describe('lazily materializing rent periods (ensureRentPeriods)', () => {
    it('writes missing periods for an owner viewer', async () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', status: 'active' })],
        rentPeriods: [],
        rentPayments: [],
      });
      await act(async () => {
        renderLedger('t1');
        await Promise.resolve();
      });
      expect(writeBatch).toHaveBeenCalled();
    });

    it('never writes for a tenant viewer', async () => {
      fakeAuth.currentUser = { uid: 'tenant1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ ownerId: 'owner1', tenantUserId: 'tenant1', status: 'active' })],
        rentPeriods: [],
        rentPayments: [],
      });
      await act(async () => {
        renderLedger('t1');
        await Promise.resolve();
      });
      expect(writeBatch).not.toHaveBeenCalled();
    });
  });
});

describe('dueSummary', () => {
  const row = (pendingPaise: number, dueDate: string) =>
    ({ pendingPaise, period: { dueDate } }) as unknown as PeriodLedgerRow;
  const today = '2026-10-20' as CalendarDate;

  it('says how much is owed and since when, once the due date has passed', () => {
    expect(dueSummary(row(600_000, '2026-09-05'), today)).toBe('₹6,000 due · overdue since 5 Sep 2026');
  });
  it('says "due by" before the due date', () => {
    expect(dueSummary(row(1_800_000, '2026-11-05'), today)).toBe('₹18,000 due by 5 Nov 2026');
  });
  it('is not overdue on the due date itself', () => {
    expect(dueSummary(row(100, '2026-10-20'), today)).toContain('due by');
  });
  it('says nothing for a paid month', () => {
    expect(dueSummary(row(0, '2026-09-05'), today)).toBeUndefined();
  });

  describe('extra charges on a month', () => {
    function setup() {
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1' })],
        rentPeriods: [
          fakeRentPeriod({
            id: 't1_2026-03',
            lineItems: [{ label: 'Tanker cleaning', amountPaise: 50_000, expenseId: 'e1' }],
            expectedPaise: 1_850_000,
          }),
        ],
        rentPayments: [],
        users: [fakeUser({ id: 'owner1' })],
      });
    }

    it('shows the rent and each charge under the month', () => {
      setup();
      const text = allText(renderLedger('t1'));
      expect(text).toContain('Rent ₹18,000 | + Tanker cleaning ₹500');
    });

    it('lets the owner remove a charge with a long press', () => {
      setup();
      const alertSpy = jest.spyOn(Alert, 'alert');
      const renderer = renderLedger('t1');
      const charge = renderer.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onLongPress === 'function' &&
          n.findAllByType(ThemedText).some(t => t.props.children === '+ Tanker cleaning ₹500'),
      );
      act(() => (charge.props as { onLongPress: () => void }).onLongPress());
      const buttons = alertSpy.mock.calls.at(-1)?.[2] ?? [];
      act(() => {
        buttons.find(b => b.text === 'Remove')?.onPress?.();
      });
      expect(updateDoc).toHaveBeenCalledWith(expect.objectContaining({ path: 'rentPeriods/t1_2026-03' }), {
        lineItems: [],
        expectedPaise: 1_800_000,
      });
    });

    it('does not let the tenant remove one', () => {
      fakeAuth.currentUser = { uid: 'tenant1' };
      setup();
      const renderer = renderLedger('t1');
      const charge = renderer.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onLongPress === 'function' &&
          n.findAllByType(ThemedText).some(t => t.props.children === '+ Tanker cleaning ₹500'),
      );
      expect(charge.props.disabled).toBe(true);
    });
  });

  describe('agreed charges', () => {
    it('lists the tenancy\'s current charges and points a recurring charge line at Charges', () => {
      fakeAuth.currentUser = { uid: 'owner1' };
      installFakeFirestore({
        tenancies: [fakeTenancy({ id: 't1', charges: [{ id: 'm', label: 'Maintenance', amountPaise: 50_000, fromKey: '2026-03' }] })],
        rentPeriods: [
          fakeRentPeriod({
            id: 't1_2026-03',
            lineItems: [{ label: 'Maintenance', amountPaise: 50_000, chargeId: 'm' }],
            expectedPaise: 1_850_000,
          }),
        ],
        rentPayments: [],
        users: [fakeUser({ id: 'owner1' })],
      });
      const onEditCharges = jest.fn();
      let renderer!: ReactTestRenderer;
      act(() => {
        renderer = create(
          <TestProviders>
            <LedgerView tenancyId="t1" onEditCharges={onEditCharges} />
          </TestProviders>,
        );
      });
      expect(allText(renderer)).toContain('Maintenance ₹500/month · from Mar 2026');

      const alertSpy = jest.spyOn(Alert, 'alert');
      const line = renderer.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onLongPress === 'function' &&
          n.findAllByType(ThemedText).some(t => t.props.children === '+ Maintenance ₹500'),
      );
      act(() => (line.props as { onLongPress: () => void }).onLongPress());
      const buttons = alertSpy.mock.calls.at(-1)?.[2] ?? [];
      act(() => {
        buttons.find(b => b.text === 'Open charges')?.onPress?.();
      });
      expect(onEditCharges).toHaveBeenCalledWith();

      const addCharge = renderer.root.find(
        (n: ReactTestInstance) => n.props.accessibilityLabel === 'Add a charge to March 2026' && n.props.onPress,
      );
      act(() => (addCharge.props as { onPress: () => void }).onPress());
      expect(onEditCharges).toHaveBeenLastCalledWith('2026-03');
    });
  });
});
