import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, Linking } from 'react-native';
import { updateDoc } from '@react-native-firebase/firestore';
import { addDays, todayIST } from '@domain/dates';
import { TextField } from '@ui/components/TextField';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { TestProviders } from '../../testUtils/providers';
import { FindHomeDetailScreen } from '../FindHomeDetailScreen';
import { FindHomeScreen } from '../FindHomeScreen';
import { whatsAppNumber } from '../listingText';

const TODAY = todayIST();

function listing(over: Record<string, unknown> = {}) {
  return {
    id: 'u1', ownerId: 'o1', unitId: 'u1', propertyId: 'p1', title: '2 BHK', locality: 'Jayanagar', city: 'Bengaluru',
    cityKey: 'bengaluru', addressLine: '', floorLabel: 'First', rentPaise: 1_800_000, depositPaise: 5_400_000,
    availableFrom: TODAY, furnishing: 'semi', preferred: 'family', note: 'Near metro', contactName: 'Asha',
    contactPhone: '98765 43210', listedOn: TODAY, expiresOn: addDays(TODAY, 20), reportedBy: [],
    ...over,
  };
}

function render(uid = 'seeker', onOpen: (l: { id: string }) => void = () => {}) {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <FindHomeScreen uid={uid} onOpen={onOpen} />
      </TestProviders>,
    );
  });
  return r;
}

function renderDetail(uid = 'seeker', listingId = 'u1', onDone = () => {}) {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <FindHomeDetailScreen uid={uid} listingId={listingId} onDone={onDone} />
      </TestProviders>,
    );
  });
  return r;
}

const cardOf = (r: ReactTestRenderer, label: string) =>
  r.root.find((n: ReactTestInstance) => n.props.accessibilityLabel === label && typeof n.props.style === 'function');

const text = (r: ReactTestRenderer) =>
  r.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');

function press(r: ReactTestRenderer, label: string) {
  const node = r.root.find(
    (n: ReactTestInstance) =>
      typeof n.props.onPress === 'function' &&
      n.props.accessibilityRole !== undefined &&
      (n.props.accessibilityLabel === label || n.findAllByType(ThemedText).some(t => t.props.children === label)),
  );
  act(() => {
    (node.props as { onPress: () => void }).onPress();
  });
}

describe('FindHomeScreen (list)', () => {
  it('shows a short card — headline, rent, availability — and opens the detail on tap', () => {
    installFakeFirestore({ listings: [listing({ listedOn: addDays(TODAY, -10) })] });
    const onOpen = jest.fn();
    const r = render('seeker', onOpen);
    const t = text(r);
    expect(t).toContain('2 BHK · Jayanagar, Bengaluru');
    expect(t).toContain('₹18,000/month');
    expect(t).toContain('· Available now');
    expect(t).not.toContain('Contact:');
    expect(t).not.toContain('NEW');
    press(r, '2 BHK · Jayanagar, Bengaluru');
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1' }));
  });

  it('badges a listing from the last 3 days as NEW', () => {
    installFakeFirestore({ listings: [listing()] });
    expect(text(render())).toContain('NEW');
  });

  it('tints a card deeper red with each report, and drops it at 4', () => {
    const reported = (n: number) =>
      listing({ id: `r${n}`, unitId: `r${n}`, title: `Flat ${n}`, reportedBy: Array.from({ length: n }, (_, i) => `x${i}`) });
    installFakeFirestore({ listings: [0, 1, 2, 3, 4].map(reported) });
    const r = render();
    const bg = (n: number) =>
      (cardOf(r, `Flat ${n} · Jayanagar, Bengaluru`).props.style as (s: { pressed: boolean }) => Array<Record<string, unknown>>)({
        pressed: false,
      })[1]?.backgroundColor;
    const tints = [1, 2, 3].map(bg);
    expect(new Set([bg(0), ...tints]).size).toBe(4);
    expect(tints.every(c => typeof c === 'string' && c.startsWith('#'))).toBe(true);
    expect(text(r)).toContain('⚠ Reported by 1 person');
    expect(text(r)).toContain('⚠ Reported by 3 people');
    expect(text(r)).not.toContain('Flat 4');
  });

  it('pages 10 at a time', () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      listing({ id: `h${i}`, unitId: `h${i}`, title: `Home ${String(i).padStart(2, '0')}`, listedOn: addDays(TODAY, -i) }),
    );
    installFakeFirestore({ listings: many });
    const r = render();
    expect(text(r)).toContain('Page 1 of 2');
    expect(text(r)).toContain('Home 00');
    expect(text(r)).not.toContain('Home 10');
    press(r, 'Next ›');
    expect(text(r)).toContain('Page 2 of 2');
    expect(text(r)).toContain('Home 11');
    expect(text(r)).not.toContain('Home 00');
    press(r, '‹ Prev');
    expect(text(r)).toContain('Home 00');
  });

  it('filters by city and search', () => {
    installFakeFirestore({
      listings: [listing(), listing({ id: 'u2', unitId: 'u2', title: '1 RK', city: 'Mysuru', cityKey: 'mysuru', locality: 'Kuvempunagar' })],
    });
    const r = render();
    press(r, 'Mysuru');
    expect(text(r)).toContain('1 RK · Kuvempunagar, Mysuru');
    expect(text(r)).not.toContain('Jayanagar');
    press(r, 'All cities');
    const search = r.root.findAllByType(TextField).find(f => f.props.label === 'Search');
    act(() => search?.props.onChangeText('jayanagar'));
    expect(text(r)).toContain('2 BHK · Jayanagar, Bengaluru');
    expect(text(r)).not.toContain('Kuvempunagar');
  });

  it('marks the owner’s own listing', () => {
    installFakeFirestore({ listings: [listing()] });
    expect(text(render('o1'))).toContain('Your listing');
  });

  it('hides expired ones and says when nothing is listed', () => {
    installFakeFirestore({ listings: [listing({ expiresOn: addDays(TODAY, -1) })] });
    expect(text(render())).toContain('No homes listed yet');
  });
});

describe('FindHomeDetailScreen', () => {
  beforeEach(() => {
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });

  it('shows the rent, details and contact', () => {
    installFakeFirestore({ listings: [listing()] });
    const t = text(renderDetail());
    expect(t).toContain('2 BHK · Jayanagar, Bengaluru');
    expect(t).toContain('₹18,000/month');
    expect(t).toContain('Deposit ₹54,000 · Semi-furnished · Family preferred · Floor: First');
    expect(t).toContain('Available now');
    expect(t).toContain('Contact: Asha, 98765 43210');
  });

  it('opens WhatsApp with +91 added and a message filled in', () => {
    installFakeFirestore({ listings: [listing()] });
    const r = renderDetail();
    const button = r.root.findAllByProps({ title: 'WhatsApp' })[0];
    act(() => {
      (button?.props as { onPress: () => void }).onPress();
    });
    expect(Linking.openURL).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/wa\.me\/919876543210\?text=Hi%20Asha/));
    expect(whatsAppNumber('+91 98765 43210')).toBe('919876543210');
  });

  it('reports a listing after confirming', () => {
    installFakeFirestore({ listings: [listing()] });
    const alert = jest.spyOn(Alert, 'alert');
    const r = renderDetail();
    press(r, 'Report 2 BHK · Jayanagar, Bengaluru');
    const buttons = alert.mock.calls.at(-1)?.[2] ?? [];
    act(() => buttons.find(b => b.text === 'Report')?.onPress?.());
    expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { reportedBy: expect.anything() });
  });

  it('opens the owner’s map pin only when they shared one', () => {
    installFakeFirestore({ listings: [listing({ mapUrl: 'https://maps.app.goo.gl/pin1' })] });
    const r = renderDetail();
    press(r, 'Open 2 BHK · Jayanagar, Bengaluru in Maps');
    expect(Linking.openURL).toHaveBeenCalledWith('https://maps.app.goo.gl/pin1');
    installFakeFirestore({ listings: [listing()] });
    expect(text(renderDetail())).not.toContain('Open in Maps');
  });

  it('offers no call or report on the owner’s own listing', () => {
    installFakeFirestore({ listings: [listing()] });
    const t = text(renderDetail('o1'));
    expect(t).toContain('Your listing');
    expect(t).not.toContain('Report');
  });

  it('says a taken or withdrawn listing is no longer listed', () => {
    installFakeFirestore({ listings: [] });
    expect(text(renderDetail())).toContain('This home is no longer listed.');
  });
});
