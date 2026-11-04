import { useState } from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, Image } from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { ThemedText } from '../ThemedText';
import { PhotoPicker, type PickedPhoto } from '../PhotoPicker';
import { TestProviders } from '../../../features/testUtils/providers';

function Harness({ max }: { max?: number }) {
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  return <PhotoPicker photos={photos} onChange={setPhotos} {...(max !== undefined ? { max } : {})} />;
}

function renderHarness(max?: number) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <Harness {...(max !== undefined ? { max } : {})} />
      </TestProviders>,
    );
  });
  return renderer;
}

function pressAddPhoto(renderer: ReactTestRenderer) {
  const tile = renderer.root.find(
    (n: ReactTestInstance) =>
      typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === 'Add photo'),
  );
  act(() => {
    (tile.props as { onPress: () => void }).onPress();
  });
}

/** Alert.alert's second button is "Choose from gallery" in PhotoPicker's
 *  own call — invoking it drives the same path launchImageLibrary takes. */
function chooseFromGallery() {
  const call = jest.mocked(Alert.alert).mock.calls.at(-1);
  const buttons = call?.[2] as Array<{ text?: string; onPress?: () => void }> | undefined;
  const button = buttons?.find(b => b.text === 'Choose from gallery');
  act(() => {
    button?.onPress?.();
  });
}

function useCamera() {
  const call = jest.mocked(Alert.alert).mock.calls.at(-1);
  const buttons = call?.[2] as Array<{ text?: string; onPress?: () => void }> | undefined;
  const button = buttons?.find(b => b.text === 'Camera');
  act(() => {
    button?.onPress?.();
  });
}

describe('PhotoPicker', () => {
  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('adds a photo picked from the gallery', async () => {
    jest.mocked(launchImageLibrary).mockResolvedValueOnce({
      assets: [{ uri: 'file:///photo1.jpg', type: 'image/jpeg' }],
    });
    const renderer = renderHarness();

    pressAddPhoto(renderer);
    await act(async () => {
      chooseFromGallery();
      await Promise.resolve();
    });

    expect(renderer.root.findAllByType(Image).some(img => (img.props as { source: { uri: string } }).source.uri === 'file:///photo1.jpg')).toBe(true);
  });

  it('adds a photo taken with the camera', async () => {
    jest.mocked(launchCamera).mockResolvedValueOnce({
      assets: [{ uri: 'file:///camera1.jpg', type: 'image/jpeg' }],
    });
    const renderer = renderHarness();

    pressAddPhoto(renderer);
    await act(async () => {
      useCamera();
      await Promise.resolve();
    });

    expect(renderer.root.findAllByType(Image).some(img => (img.props as { source: { uri: string } }).source.uri === 'file:///camera1.jpg')).toBe(true);
  });

  it('removes a photo when its "✕" is pressed', async () => {
    jest.mocked(launchImageLibrary).mockResolvedValueOnce({
      assets: [{ uri: 'file:///photo1.jpg', type: 'image/jpeg' }],
    });
    const renderer = renderHarness();
    pressAddPhoto(renderer);
    await act(async () => {
      chooseFromGallery();
      await Promise.resolve();
    });
    expect(renderer.root.findAllByType(Image)).toHaveLength(1);

    const removeButton = renderer.root.find(
      (n: ReactTestInstance) =>
        typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === '✕'),
    );
    act(() => {
      (removeButton.props as { onPress: () => void }).onPress();
    });

    expect(renderer.root.findAllByType(Image)).toHaveLength(0);
  });

  it('hides "Add photo" once the cap is reached', async () => {
    jest.mocked(launchImageLibrary).mockResolvedValueOnce({
      assets: [{ uri: 'file:///a.jpg', type: 'image/jpeg' }, { uri: 'file:///b.jpg', type: 'image/jpeg' }],
    });
    const renderer = renderHarness(2);
    pressAddPhoto(renderer);
    await act(async () => {
      chooseFromGallery();
      await Promise.resolve();
    });

    expect(
      renderer.root.findAllByType(ThemedText).some(t => t.props.children === 'Add photo'),
    ).toBe(false);
  });

  it('opens the zoom viewer when a thumbnail is tapped', async () => {
    jest.mocked(launchImageLibrary).mockResolvedValueOnce({
      assets: [{ uri: 'file:///photo1.jpg', type: 'image/jpeg' }],
    });
    const renderer = renderHarness();
    pressAddPhoto(renderer);
    await act(async () => {
      chooseFromGallery();
      await Promise.resolve();
    });

    // Predicate-based find, not findAllByType(Pressable) — see
    // LedgerScreen.test.tsx's identical comment on why the latter comes up
    // empty under this RN/test-renderer combination.
    const thumb = renderer.root.find(
      (n: ReactTestInstance) =>
        typeof n.props.onPress === 'function' &&
        n.findAllByType(Image).some(img => (img.props as { source: { uri: string } }).source.uri === 'file:///photo1.jpg'),
    );
    act(() => {
      (thumb.props as { onPress: () => void }).onPress();
    });

    expect(renderer.root.findAllByType(ThemedText).some(t => t.props.children === '✕ Close')).toBe(true);
  });
});
