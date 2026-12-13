import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../../features/testUtils/providers';
import { NetworkStatusBanner } from '../NetworkStatusBanner';

type Listener = (state: NetInfoState) => void;

function renderBanner() {
  let listener!: Listener;
  jest.mocked(NetInfo.addEventListener).mockImplementation(cb => {
    listener = cb as Listener;
    return jest.fn();
  });
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <NetworkStatusBanner />
      </TestProviders>,
    );
  });
  return { renderer, emit: (state: Partial<NetInfoState>) => act(() => listener(state as NetInfoState)) };
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

const ONLINE = { isConnected: true, isInternetReachable: true };
const OFFLINE = { isConnected: false, isInternetReachable: false };
const UNKNOWN = { isConnected: null, isInternetReachable: null };
const CONFIRM_MS = 1500;

const wait = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

describe('NetworkStatusBanner', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders nothing before any network state has been reported', () => {
    const { renderer } = renderBanner();
    expect(allText(renderer)).toBe('');
  });

  it('renders nothing on an initial online report — nothing to recover from yet', () => {
    const { renderer, emit } = renderBanner();
    emit(ONLINE);
    expect(allText(renderer)).toBe('');
  });

  it('treats NetInfo\'s launch-time "not checked yet" (null) report as online, not offline', () => {
    const { renderer, emit } = renderBanner();
    emit(UNKNOWN);
    wait(CONFIRM_MS + 100);
    expect(allText(renderer)).toBe('');
  });

  it('shows "No internet connection" once an offline report holds for the confirm delay', () => {
    const { renderer, emit } = renderBanner();
    emit(OFFLINE);
    expect(allText(renderer)).toBe(''); // not yet
    wait(CONFIRM_MS);
    expect(allText(renderer)).toContain('No internet connection');
  });

  it('never shows anything for a brief offline blip that recovers within the confirm delay', () => {
    const { renderer, emit } = renderBanner();
    emit(OFFLINE);
    wait(CONFIRM_MS / 2);
    emit(ONLINE);
    wait(5000);
    expect(allText(renderer)).toBe('');
  });

  it('treats isInternetReachable: false as offline even when isConnected is true', () => {
    const { renderer, emit } = renderBanner();
    emit({ isConnected: true, isInternetReachable: false });
    wait(CONFIRM_MS);
    expect(allText(renderer)).toContain('No internet connection');
  });

  it('shows "Back online" after recovering from offline, then hides once the hold period passes', () => {
    const { renderer, emit } = renderBanner();
    emit(OFFLINE);
    wait(CONFIRM_MS);
    emit(ONLINE);
    expect(allText(renderer)).toContain('Back online');

    act(() => {
      jest.advanceTimersByTime(2000 + 300); // hold period + slide-out duration
    });
    expect(allText(renderer)).not.toContain('Back online');
    expect(allText(renderer)).not.toContain('No internet connection');
  });

  it('unsubscribes on unmount', () => {
    const unsubscribe = jest.fn();
    jest.mocked(NetInfo.addEventListener).mockReturnValue(unsubscribe);
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <TestProviders>
          <NetworkStatusBanner />
        </TestProviders>,
      );
    });
    act(() => {
      renderer.unmount();
    });
    expect(unsubscribe).toHaveBeenCalled();
  });
});
