import { Alert } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { getDoc, writeBatch, type Timestamp } from '@react-native-firebase/firestore';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import RNShare from 'react-native-share';
import ImageResizer from '@bam.tech/react-native-image-resizer';
import {
  DocumentTooLargeError,
  FALLBACK_STEPS,
  MAX_DOCUMENT_BASE64,
  addTenancyDocument,
  base64Bytes,
  deleteTenancyDocument,
  pickDocumentPhoto,
} from '@lib/tenancyDocuments';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { ZoomableImageViewer } from '@ui/components/ZoomableImageViewer';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { TestProviders } from '../../testUtils/providers';
import { TenancyDocumentsCard } from '../TenancyDocumentsCard';

type Batch = { set: jest.Mock; delete: jest.Mock; commit: jest.Mock };
function trackBatches(): Batch[] {
  const batches: Batch[] = [];
  jest.mocked(writeBatch).mockImplementation(() => {
    const b = { set: jest.fn(), update: jest.fn(), delete: jest.fn(), commit: jest.fn(() => Promise.resolve()) };
    batches.push(b);
    return b as unknown as ReturnType<typeof writeBatch>;
  });
  return batches;
}

const flush = () => act(async () => {});

describe('tenancyDocuments lib', () => {
  it('compresses through the picker and returns the base64 photo', async () => {
    jest.mocked(launchCamera).mockResolvedValueOnce({ assets: [{ base64: 'QUJDRA==' }] });
    await expect(pickDocumentPhoto('camera')).resolves.toEqual({ base64: 'QUJDRA==', sizeBytes: 4 });
    expect(launchCamera).toHaveBeenCalledWith(
      expect.objectContaining({ includeBase64: true, maxWidth: 1400, maxHeight: 1400, quality: 0.5 }),
    );
  });

  it('returns null when cancelled', async () => {
    jest.mocked(launchImageLibrary).mockResolvedValueOnce({ didCancel: true });
    await expect(pickDocumentPhoto('gallery')).resolves.toBeNull();
  });

  describe('a photo still too large after the picker', () => {
    const TOO_BIG = 'a'.repeat(MAX_DOCUMENT_BASE64 + 1);
    /** base64 the fake file reader returns, per resized-file uri. */
    let fileContents: Record<string, string>;
    beforeEach(() => {
      fileContents = {};
      global.fetch = jest.fn((uri: string) =>
        Promise.resolve({ blob: () => Promise.resolve({ uri }) }),
      ) as unknown as typeof fetch;
      class FakeReader {
        result: string | null = null;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        readAsDataURL(blob: { uri: string }) {
          this.result = `data:image/jpeg;base64,${fileContents[blob.uri] ?? ''}`;
          this.onload?.();
        }
      }
      global.FileReader = FakeReader as unknown as typeof FileReader;
      jest.mocked(launchImageLibrary).mockResolvedValueOnce({ assets: [{ uri: 'file:///p.jpg', base64: TOO_BIG }] });
    });

    it('is re-compressed step by step until it fits', async () => {
      fileContents = { 'file:///p.jpg-resized-1280': TOO_BIG, 'file:///p.jpg-resized-1024': 'QUJD' };
      await expect(pickDocumentPhoto('gallery')).resolves.toEqual({ base64: 'QUJD', sizeBytes: 3 });
      expect(ImageResizer.createResizedImage).toHaveBeenCalledTimes(2);
      expect(jest.mocked(ImageResizer.createResizedImage).mock.calls.map(c => [c[1], c[4]])).toEqual([
        [1280, 50],
        [1024, 40],
      ]);
    });

    it('is refused only if even the smallest step is too large', async () => {
      fileContents = Object.fromEntries(FALLBACK_STEPS.map(st => [`file:///p.jpg-resized-${st.maxSide}`, TOO_BIG]));
      await expect(pickDocumentPhoto('gallery')).rejects.toBeInstanceOf(DocumentTooLargeError);
      expect(ImageResizer.createResizedImage).toHaveBeenCalledTimes(FALLBACK_STEPS.length);
    });
  });

  it('base64Bytes accounts for padding', () => {
    expect(base64Bytes('QUJD')).toBe(3);
    expect(base64Bytes('QUI=')).toBe(2);
    expect(base64Bytes('QQ==')).toBe(1);
  });

  it('writes the metadata and the image under the same id, in one batch', async () => {
    const batches = trackBatches();
    const id = await addTenancyDocument({
      ownerId: 'owner1',
      tenancyId: 't1',
      label: '  Aadhaar ',
      photo: { base64: 'QUJD', sizeBytes: 3 },
    });
    expect(batches).toHaveLength(1);
    const [[metaRef, meta], [fileRef, file]] = batches[0]!.set.mock.calls;
    expect(metaRef.path).toBe(`tenancyDocuments/${id}`);
    expect(fileRef.path).toBe(`tenancyDocumentFiles/${id}`);
    expect(meta).toMatchObject({ ownerId: 'owner1', tenancyId: 't1', label: 'Aadhaar', mimeType: 'image/jpeg', sizeBytes: 3 });
    expect(file).toEqual({ ownerId: 'owner1', tenancyId: 't1', data: 'QUJD' });
  });

  it('refuses a blank name', async () => {
    await expect(
      addTenancyDocument({ ownerId: 'o', tenancyId: 't', label: ' ', photo: { base64: 'QQ==', sizeBytes: 1 } }),
    ).rejects.toThrow('name');
  });

  it('deletes both docs together', async () => {
    const batches = trackBatches();
    await deleteTenancyDocument('d1');
    expect(batches[0]!.delete.mock.calls.map(c => c[0].path)).toEqual(['tenancyDocumentFiles/d1', 'tenancyDocuments/d1']);
  });
});

describe('TenancyDocumentsCard', () => {
  const createdAt = { toDate: () => new Date('2026-12-01T10:00:00Z'), seconds: 0, nanoseconds: 0 } as unknown as Timestamp;
  const aadhaar = { id: 'd1', ownerId: 'owner1', tenancyId: 't1', label: 'Aadhaar', mimeType: 'image/jpeg', sizeBytes: 250_000, createdAt };

  function render({ readOnly = false }: { readOnly?: boolean } = {}): ReactTestRenderer {
    let r!: ReactTestRenderer;
    act(() => {
      r = create(
        <TestProviders>
          <TenancyDocumentsCard tenancyId="t1" ownerId="owner1" readOnly={readOnly} />
        </TestProviders>,
      );
    });
    return r;
  }
  const texts = (r: ReactTestRenderer) =>
    r.root.findAllByType(ThemedText).map(t => [t.props.children].flat().join('')).join(' | ');
  const button = (r: ReactTestRenderer, title: string) =>
    r.root.findAllByType(ThemedButton).find(b => b.props.title === title)!;

  afterEach(() => jest.restoreAllMocks());

  it('lists documents with date and size', () => {
    installFakeFirestore({ tenancyDocuments: [aadhaar] });
    const r = render();
    expect(texts(r)).toContain('Aadhaar');
    expect(texts(r)).toContain('1 Dec 2026');
    expect(texts(r)).toContain('244 KB');
    expect(texts(r)).toContain('Deleted automatically when the tenant moves out');
  });

  it('adds a photo from the gallery with a suggested name', async () => {
    installFakeFirestore({ tenancyDocuments: [] });
    const batches = trackBatches();
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find(b => b.text === 'Choose from gallery')?.onPress?.();
    });
    jest.mocked(launchImageLibrary).mockResolvedValueOnce({ assets: [{ base64: 'QUJD' }] });
    const r = render();
    expect(texts(r)).toContain('No documents yet');

    act(() => r.root.findByProps({ accessibilityLabel: 'Add document' }).props.onPress());
    await flush();
    expect(texts(r)).toContain('Photo ready');
    act(() => r.root.findAllByType(TextField)[0]!.props.onChangeText('Rental agreement'));
    await act(async () => button(r, 'Save').props.onPress());

    expect(batches[0]!.set.mock.calls[0]![1]).toMatchObject({ label: 'Rental agreement', tenancyId: 't1' });
    expect(texts(r)).not.toContain('Photo ready');
  });

  it('opens a preview and shares the image', async () => {
    installFakeFirestore({ tenancyDocuments: [aadhaar] });
    jest.mocked(getDoc).mockResolvedValueOnce({ exists: () => true, data: () => ({ data: 'QUJD' }) } as never);
    const r = render();
    await act(async () => r.root.findByProps({ accessibilityLabel: 'Open Aadhaar' }).props.onPress());

    const viewer = r.root.findByType(ZoomableImageViewer);
    expect(viewer.props.visible).toBe(true);
    expect(viewer.props.uris).toEqual(['data:image/jpeg;base64,QUJD']);
    await act(async () => button(r, 'Download / Share').props.onPress());
    expect(RNShare.open).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'data:image/jpeg;base64,QUJD', type: 'image/jpeg', filename: 'Aadhaar' }),
    );
  });

  describe('read-only, for the tenant (DECISIONS #28)', () => {
    it('lists and opens documents, but offers no add, delete or long-press', async () => {
      installFakeFirestore({ tenancyDocuments: [aadhaar] });
      jest.mocked(getDoc).mockResolvedValueOnce({ exists: () => true, data: () => ({ data: 'QUJD' }) } as never);
      const r = render({ readOnly: true });
      expect(texts(r)).toContain('Added by your owner');
      expect(r.root.findAllByProps({ accessibilityLabel: 'Add document' })).toHaveLength(0);
      const row = r.root.findByProps({ accessibilityLabel: 'Open Aadhaar' });
      expect(row.props.onLongPress).toBeUndefined();

      await act(async () => row.props.onPress());
      expect(r.root.findByType(ZoomableImageViewer).props.visible).toBe(true);
      expect(button(r, 'Download / Share')).toBeDefined();
      expect(button(r, 'Delete')).toBeUndefined();
    });

    it("says so when the owner hasn't added any", () => {
      installFakeFirestore({ tenancyDocuments: [] });
      const r = render({ readOnly: true });
      expect(texts(r)).toContain("Your owner hasn't added any documents yet.");
    });
  });
});
