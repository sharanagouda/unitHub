import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../../features/testUtils/providers';
import { OfflineBanner } from '../OfflineBanner';

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

describe('OfflineBanner', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders nothing when not visible', () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <TestProviders>
          <OfflineBanner visible={false} />
        </TestProviders>,
      );
    });
    expect(allText(renderer)).not.toContain("You're offline");
  });

  it('does not flash the banner for a momentary flip — Firestore’s first, cache-served snapshot', () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <TestProviders>
          <OfflineBanner visible={true} />
        </TestProviders>,
      );
    });
    // Resolves (the server snapshot lands) well before the show-delay —
    // same timing as a brief online flicker, not a real offline stretch.
    act(() => {
      renderer.update(
        <TestProviders>
          <OfflineBanner visible={false} />
        </TestProviders>,
      );
    });
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(allText(renderer)).not.toContain("You're offline");
  });

  it('shows the banner once visible stays true past the show-delay', () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <TestProviders>
          <OfflineBanner visible={true} />
        </TestProviders>,
      );
    });
    expect(allText(renderer)).not.toContain("You're offline"); // not yet — still within the delay

    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(allText(renderer)).toContain("You're offline");
  });

  it('hides again as soon as visible goes false, after having shown', () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <TestProviders>
          <OfflineBanner visible={true} />
        </TestProviders>,
      );
    });
    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(allText(renderer)).toContain("You're offline");

    act(() => {
      renderer.update(
        <TestProviders>
          <OfflineBanner visible={false} />
        </TestProviders>,
      );
    });
    expect(allText(renderer)).not.toContain("You're offline");
  });
});
