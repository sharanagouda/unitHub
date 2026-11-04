import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { ThemedText } from '../ThemedText';
import { ZoomableImageViewer } from '../ZoomableImageViewer';
import { TestProviders } from '../../../features/testUtils/providers';

function render(props: { uris: string[]; initialIndex: number; visible: boolean; onClose: () => void }) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <ZoomableImageViewer {...props} />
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

describe('ZoomableImageViewer', () => {
  it('renders nothing when not visible', () => {
    const renderer = render({ uris: ['https://x.test/a.jpg'], initialIndex: 0, visible: false, onClose: jest.fn() });
    expect(allText(renderer)).not.toContain('Close');
  });

  it('shows the close action and a 1/1 counter for a single image', () => {
    const renderer = render({ uris: ['https://x.test/a.jpg'], initialIndex: 0, visible: true, onClose: jest.fn() });
    const text = allText(renderer);
    expect(text).toContain('✕ Close');
    expect(text).toContain('1 / 1');
  });

  it('calls onClose when "✕ Close" is pressed', () => {
    const onClose = jest.fn();
    const renderer = render({ uris: ['https://x.test/a.jpg'], initialIndex: 0, visible: true, onClose });

    const closeButton = renderer.root.find(
      (n: ReactTestInstance) =>
        typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === '✕ Close'),
    );
    act(() => {
      (closeButton.props as { onPress: () => void }).onPress();
    });

    expect(onClose).toHaveBeenCalled();
  });

  it('shows the tapped index and prev/next controls for multiple images', () => {
    const renderer = render({
      uris: ['https://x.test/a.jpg', 'https://x.test/b.jpg'],
      initialIndex: 1,
      visible: true,
      onClose: jest.fn(),
    });
    const text = allText(renderer);
    expect(text).toContain('2 / 2');
    expect(text).toContain('‹ Prev');
    expect(text).toContain('Next ›');
  });
});
