import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import RNShare from 'react-native-share';
import Clipboard from '@react-native-clipboard/clipboard';
import { Alert } from 'react-native';
import { deleteDoc, setDoc } from '@react-native-firebase/firestore';
import { addDays, todayIST } from '@domain/dates';
import { Card } from '@ui/components/Card';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeFloor, fakeProperty, fakeTenancy, fakeUnit, fakeUser } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { ShareVacancyScreen } from '../ShareVacancyScreen';

function render(): ReactTestRenderer {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <ShareVacancyScreen route={{ params: { unitId: 'unit1' } }} uid="owner1" />
      </TestProviders>,
    );
  });
  return r;
}
const field = (r: ReactTestRenderer, label: string) => r.root.findAllByType(TextField).find(f => f.props.label === label)!;
const preview = (r: ReactTestRenderer) =>
  r.root
    .findAllByType(Card)[0]!
    .findAllByType(ThemedText)
    .map(t => [t.props.children].flat().join(''))
    .join('\n');

describe('ShareVacancyScreen', () => {
  beforeEach(() => {
    installFakeFirestore({
      units: [fakeUnit({ id: 'unit1', propertyId: 'prop1', floorId: 'floor1', bhkType: '2 BHK' })],
      floors: [fakeFloor({ id: 'floor1', label: 'First floor' })],
      properties: [fakeProperty({ id: 'prop1', addressLine: '12 MG Road', city: 'Bengaluru' })],
      users: [fakeUser({ id: 'owner1', name: 'Suresh', phone: '+919876543210' })],
      tenancies: [
        fakeTenancy({ id: 'old', unitId: 'unit1', status: 'ended', moveInDate: '2025-01-01', depositPaise: 5_000_000 }),
        fakeTenancy({ id: 'other', unitId: 'unit9', rentRevisions: [{ effectiveFrom: '2026-01-01', rentPaise: 99_900_00 }] }),
      ],
    });
  });

  it("prefills from the unit and its last tenancy, and never shows the full address", () => {
    const r = render();
    expect(field(r, 'Rent per month (₹)').props.value).toBe('18000');
    expect(field(r, 'Deposit (₹)').props.value).toBe('50000');
    const msg = preview(r);
    expect(msg).toContain('*2 BHK for rent* — Bengaluru');
    expect(msg).toContain('Floor: First floor');
    expect(msg).toContain('📞 Contact: Suresh, +91 98765 43210');
    expect(msg).not.toContain('12 MG Road');
  });

  it('shares the edited message', async () => {
    const r = render();
    act(() => field(r, 'Area / locality').props.onChangeText('Jayanagar'));
    act(() => field(r, 'Rent per month (₹)').props.onChangeText('20,000'));
    const button = r.root.findAllByType(ThemedButton).find(b => b.props.title === 'Share vacancy')!;
    await act(async () => button.props.onPress());
    const arg = jest.mocked(RNShare.open).mock.calls.at(-1)![0] as { message: string; urls?: string[] };
    expect(arg.message).toContain('— Jayanagar, Bengaluru');
    expect(arg.message).toContain('Rent: *₹20,000/month*');
    expect(arg.urls).toBeUndefined(); // no photos picked
    // Copied too, for apps that drop pre-filled text (Facebook, Instagram).
    expect(Clipboard.setString).toHaveBeenCalledWith(arg.message);
  });

  describe('Find a home listing', () => {
    const listButton = (r: ReactTestRenderer, title: string) => r.root.findAllByType(ThemedButton).find(b => b.props.title === title);

    it('publishes the details without the address unless the owner turns it on', async () => {
      const r = render();
      act(() => field(r, 'Area / locality').props.onChangeText('Jayanagar'));
      await act(async () => {
        await listButton(r, 'List in Find a home')!.props.onPress();
      });
      expect(setDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          ownerId: 'owner1',
          unitId: 'unit1',
          title: '2 BHK',
          locality: 'Jayanagar',
          city: 'Bengaluru',
          cityKey: 'bengaluru',
          addressLine: '',
          rentPaise: 1_800_000,
          contactName: 'Suresh',
          expiresOn: addDays(todayIST(), 30),
          reportedBy: [],
        }),
      );

      const toggle = r.root.findAll(n => n.props.accessibilityLabel === 'Show full address' && n.props.onValueChange)[0];
      act(() => toggle?.props.onValueChange(true));
      await act(async () => {
        await listButton(r, 'List in Find a home')!.props.onPress();
      });
      expect(setDoc).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ addressLine: '12 MG Road', mapUrl: '' }));
    });

    it('shares a map pin only when turned on, and only a Google Maps link', async () => {
      const r = render();
      const mapSwitch = r.root.findAll(n => n.props.accessibilityLabel === 'Share map location' && n.props.onValueChange)[0];
      act(() => mapSwitch?.props.onValueChange(true));
      act(() => field(r, 'Google Maps link').props.onChangeText('https://evil.com/x'));
      expect(listButton(r, 'List in Find a home')!.props.disabled).toBe(true);
      act(() => field(r, 'Google Maps link').props.onChangeText('https://maps.app.goo.gl/pin1'));
      await act(async () => {
        await listButton(r, 'List in Find a home')!.props.onPress();
      });
      expect(setDoc).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ mapUrl: 'https://maps.app.goo.gl/pin1' }));
    });

    it('an existing listing prefills, renews keeping its reports, and can be removed', async () => {
      const today = todayIST();
      installFakeFirestore({
        units: [fakeUnit({ id: 'unit1', propertyId: 'prop1', floorId: 'floor1', bhkType: '2 BHK' })],
        floors: [fakeFloor({ id: 'floor1', label: 'First floor' })],
        properties: [fakeProperty({ id: 'prop1', addressLine: '12 MG Road', city: 'Bengaluru' })],
        users: [fakeUser({ id: 'owner1', name: 'Suresh', phone: '+919876543210' })],
        tenancies: [],
        listings: [
          {
            id: 'unit1', ownerId: 'owner1', unitId: 'unit1', propertyId: 'prop1', title: '2 BHK', locality: 'Jayanagar',
            city: 'Bengaluru', cityKey: 'bengaluru', addressLine: '', floorLabel: 'First floor', rentPaise: 2_100_000,
            depositPaise: 0, availableFrom: today, furnishing: 'full', preferred: 'any', note: '', contactName: 'Suresh',
            contactPhone: '+91 98765 43210', listedOn: addDays(today, -10), expiresOn: addDays(today, 20), reportedBy: ['x'],
          },
        ],
      });
      const r = render();
      expect(field(r, 'Rent per month (₹)').props.value).toBe('21000');
      const all = r.root.findAllByType(ThemedText).map(t => [t.props.children].flat().join('')).join('|');
      expect(all).toContain('Reported by 1 person.');
      await act(async () => {
        await listButton(r, 'Update and renew listing')!.props.onPress();
      });
      expect(setDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ listedOn: addDays(today, -10), reportedBy: ['x'], furnishing: 'full' }),
      );

      const alert = jest.spyOn(Alert, 'alert');
      act(() => listButton(r, 'Remove listing')!.props.onPress());
      await act(async () => {
        alert.mock.calls.at(-1)?.[2]?.find(b => b.text === 'Remove')?.onPress?.();
      });
      expect(deleteDoc).toHaveBeenCalled();
    });
  });
});
