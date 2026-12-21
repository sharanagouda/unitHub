import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import RNShare from 'react-native-share';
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
    .findByType(Card)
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
  });
});
