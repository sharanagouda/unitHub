import { Alert, Share } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { deleteDoc, setDoc } from '@react-native-firebase/firestore';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { TestProviders } from '../../testUtils/providers';
import { ElectricityCard } from '../ElectricityCard';

const ts = (ms: number) => ({ toMillis: () => ms });
const reading = (id: string, date: string, value: number, ratePaise = 800, at = 0) => ({
  id, ownerId: 'o1', meterId: 'm1', date, reading: value, ratePaise, createdAt: ts(at),
});
const unit = (id: string, status = 'active') => ({ id, ownerId: 'o1', meterId: 'm1', status });

function render(): ReactTestRenderer {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <ElectricityCard ownerId="o1" meterId="m1" meterLabel="RR 123" unitId="u1" unitLabel="Room 101" />
      </TestProviders>,
    );
  });
  return r;
}
const texts = (r: ReactTestRenderer) =>
  r.root.findAllByType(ThemedText).map(t => [t.props.children].flat().join('')).join(' | ');
const button = (r: ReactTestRenderer, title: string) =>
  r.root.findAllByType(ThemedButton).find(b => b.props.title === title)!;
const pressText = (r: ReactTestRenderer, label: string) =>
  act(() => r.root.findAll(n => n.props.accessibilityRole === 'button' && n.props.onPress && texts({ root: n } as never).includes(label))[0]!.props.onPress());

afterEach(() => jest.restoreAllMocks());

describe('ElectricityCard', () => {
  it('asks for a first reading when there is none', () => {
    installFakeFirestore({ meterReadings: [], units: [unit('u1')] });
    expect(texts(render())).toContain("Enter this month's meter reading to start");
  });

  it('shows units used × rate and the bill, newest first', () => {
    installFakeFirestore({
      meterReadings: [reading('a', '2026-11-01', 100, 800, 1), reading('b', '2026-12-01', 220, 850, 2)],
      units: [unit('u1')],
    });
    const t = texts(render());
    expect(t).toContain('Last reading 220 on 1 Dec 2026');
    expect(t).toContain('120 units × ₹8.50/unit');
    expect(t).toContain('₹1,020');
    expect(t).not.toContain('share');
  });

  it("splits a shared meter's bill equally across active units", () => {
    installFakeFirestore({
      meterReadings: [reading('a', '2026-11-01', 100, 800, 1), reading('b', '2026-12-01', 200, 800, 2)],
      units: [unit('u1'), unit('u2'), unit('u3', 'archived')],
    });
    const t = texts(render());
    expect(t).toContain('shared by 2 units');
    expect(t).toContain("this unit's share ₹400");
  });

  it('shares the bill with the split', () => {
    installFakeFirestore({
      meterReadings: [reading('a', '2026-11-01', 100, 800, 1), reading('b', '2026-12-01', 200, 800, 2)],
      units: [unit('u1'), unit('u2')],
    });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const r = render();
    pressText(r, 'Share bill');
    const msg = share.mock.calls[0]![0] as { message: string };
    expect(msg.message).toContain('Electricity bill — Room 101');
    expect(msg.message).toContain('100 → 200 = 100 units');
    expect(msg.message).toContain('Your share (meter shared by 2 units): ₹400');
  });

  it('adds a reading with the last rate prefilled', async () => {
    installFakeFirestore({ meterReadings: [reading('a', '2026-11-01', 100, 850, 1)], units: [unit('u1')] });
    const r = render();
    act(() => button(r, 'Add meter reading').props.onPress());
    const fields = r.root.findAllByType(TextField);
    expect(fields.find(f => f.props.label === 'Price per unit (₹)')!.props.value).toBe('8.5');
    act(() => fields.find(f => f.props.label === 'Meter reading')!.props.onChangeText('180.25'));
    await act(async () => button(r, 'Save reading').props.onPress());
    expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ownerId: 'o1', meterId: 'm1', reading: 180.3, ratePaise: 850 }),
    );
  });

  it('asks before saving a reading lower than the last one', async () => {
    installFakeFirestore({ meterReadings: [reading('a', '2026-11-01', 100, 800, 1)], units: [unit('u1')] });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.mocked(setDoc).mockClear();
    const r = render();
    act(() => button(r, 'Add meter reading').props.onPress());
    act(() => r.root.findAllByType(TextField).find(f => f.props.label === 'Meter reading')!.props.onChangeText('50'));
    await act(async () => button(r, 'Save reading').props.onPress());
    expect(alert.mock.calls[0]![0]).toBe('Lower than the last reading');
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('deletes the latest reading after confirming', () => {
    installFakeFirestore({
      meterReadings: [reading('a', '2026-11-01', 100, 800, 1), reading('b', '2026-12-01', 200, 800, 2)],
      units: [unit('u1')],
    });
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find(b => b.text === 'Delete')?.onPress?.();
    });
    const r = render();
    pressText(r, 'Delete reading');
    expect(jest.mocked(deleteDoc).mock.calls.at(-1)![0]).toMatchObject({ path: 'meterReadings/b' });
  });
});
