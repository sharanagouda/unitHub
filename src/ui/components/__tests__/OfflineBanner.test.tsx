import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../../features/testUtils/providers';
import { OfflineBanner } from '../OfflineBanner';

type Listener = (state: NetInfoState) => void;

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

/** Renders the banner and returns controls for `visible` and the device's network. */
function setup(initialVisible: boolean) {
  let listener: Listener | undefined;
  jest.mocked(NetInfo.addEventListener).mockImplementation(cb => {
    listener = cb as Listener;
    return jest.fn();
  });
  const view = (visible: boolean) => (
    <TestProviders>
      <OfflineBanner visible={visible} />
    </TestProviders>
  );
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(view(initialVisible));
  });
  return {
    renderer,
    setVisible: (v: boolean) => act(() => renderer.update(view(v))),
    setDeviceOffline: (offline: boolean) =>
      act(() => listener?.({ isConnected: !offline, isInternetReachable: !offline } as NetInfoState)),
    wait: (ms: number) =>
      act(() => {
        jest.advanceTimersByTime(ms);
      }),
  };
}

const OFFLINE_TEXT = "You're offline";

describe('OfflineBanner', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders nothing when not visible', () => {
    const { renderer, setDeviceOffline, wait } = setup(false);
    setDeviceOffline(true);
    wait(10_000);
    expect(allText(renderer)).not.toContain(OFFLINE_TEXT);
  });

  it('does not show on a connected device while the first server snapshot is slow (app launch)', () => {
    const { renderer, setDeviceOffline, setVisible, wait } = setup(true);
    setDeviceOffline(false);
    wait(3000); // a slow cold-start round trip — still cache-served
    expect(allText(renderer)).not.toContain(OFFLINE_TEXT);
    setVisible(false); // server snapshot lands
    wait(10_000);
    expect(allText(renderer)).not.toContain(OFFLINE_TEXT);
  });

  it('shows quickly when the device is actually offline', () => {
    const { renderer, setDeviceOffline, wait } = setup(true);
    setDeviceOffline(true);
    expect(allText(renderer)).not.toContain(OFFLINE_TEXT); // still within the short delay
    wait(500);
    expect(allText(renderer)).toContain(OFFLINE_TEXT);
  });

  it('does not flash for a momentary cache-served snapshot even while offline', () => {
    const { renderer, setDeviceOffline, setVisible, wait } = setup(true);
    setDeviceOffline(true);
    setVisible(false);
    wait(1000);
    expect(allText(renderer)).not.toContain(OFFLINE_TEXT);
  });

  it('still flags data that stays cache-only for a long time on a "connected" device', () => {
    const { renderer, setDeviceOffline, wait } = setup(true);
    setDeviceOffline(false);
    wait(6000);
    expect(allText(renderer)).toContain(OFFLINE_TEXT);
  });

  it('hides again as soon as visible goes false, after having shown', () => {
    const { renderer, setDeviceOffline, setVisible, wait } = setup(true);
    setDeviceOffline(true);
    wait(500);
    expect(allText(renderer)).toContain(OFFLINE_TEXT);
    setVisible(false);
    expect(allText(renderer)).not.toContain(OFFLINE_TEXT);
  });
});
