import { currentT as t } from '@i18n';
import { collection, doc, getDoc, getDocs, query, serverTimestamp, where, writeBatch } from '@react-native-firebase/firestore';
import ImageResizer from '@bam.tech/react-native-image-resizer';
import { launchCamera, launchImageLibrary, type ImagePickerResponse } from 'react-native-image-picker';
import { handlePhotoAccessError } from './photoAccess';
import RNShare from 'react-native-share';
import { firestoreDb } from '@data/firestore';
import { tenancyDocumentFileRef, tenancyDocumentRef } from '@data/refs';

/**
 * Tenant document photos kept in Firestore (docs/DECISIONS.md #22). A
 * Firestore doc is capped at 1 MiB, so each photo is shrunk by the picker
 * (long edge ≤ 1400 px, JPEG quality 0.5 — typically 120–300 KB, still
 * sharp enough to read an ID card). If its base64 still exceeds
 * MAX_DOCUMENT_BASE64 (~400 KB of JPEG) it is re-compressed in steps
 * (FALLBACK_STEPS) until it fits; only a photo that doesn't fit even at the
 * last step is refused. firestore.rules enforces a looser hard cap (~700
 * KB), so photos saved before this tighter limit stay valid.
 *
 * The tighter size and the per-tenancy cap keep the free plan's 1 GB of
 * Firestore storage from filling up with photos.
 */

export const MAX_DOCUMENT_BASE64 = 540_000;
export const MAX_DOCUMENTS_PER_TENANCY = 10;
const PICK_OPTIONS = {
  mediaType: 'photo',
  includeBase64: true,
  maxWidth: 1400,
  maxHeight: 1400,
  quality: 0.5,
} as const;
/** Progressively smaller re-compressions for a photo that's still too large. */
export const FALLBACK_STEPS = [
  { maxSide: 1280, quality: 50 },
  { maxSide: 1024, quality: 40 },
  { maxSide: 800, quality: 35 },
] as const;
/** Well under Firestore's 500-writes-per-batch limit. */
const BATCH_SIZE = 400;

export interface PickedDocumentPhoto {
  base64: string;
  sizeBytes: number;
}

export class DocumentTooLargeError extends Error {
  constructor() {
    super('This photo is too large to save, even after compressing. Try again with less in the frame.');
  }
}

/** Approximate decoded size of a base64 string. */
export function base64Bytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

/** Opens the camera or gallery; null when cancelled. Throws on picker errors or an oversized photo. */
export async function pickDocumentPhoto(source: 'camera' | 'gallery'): Promise<PickedDocumentPhoto | null> {
  const response: ImagePickerResponse =
    source === 'camera'
      ? await launchCamera({ ...PICK_OPTIONS, saveToPhotos: false })
      : await launchImageLibrary({ ...PICK_OPTIONS, selectionLimit: 1 });
  if (response.didCancel) return null;
  if (handlePhotoAccessError(response, source)) return null;
  if (response.errorMessage) throw new Error(response.errorMessage);
  const asset = response.assets?.[0];
  if (!asset?.base64) return null;
  if (asset.base64.length <= MAX_DOCUMENT_BASE64) return { base64: asset.base64, sizeBytes: base64Bytes(asset.base64) };
  if (!asset.uri) throw new DocumentTooLargeError();
  return shrinkToFit(asset.uri);
}

/** Reads a local file:// image as base64 (no data: prefix). */
async function readFileBase64(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the photo.'));
    reader.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

/** Re-compresses a too-large photo step by step until its base64 fits. */
export async function shrinkToFit(uri: string): Promise<PickedDocumentPhoto> {
  for (const step of FALLBACK_STEPS) {
    const resized = await ImageResizer.createResizedImage(uri, step.maxSide, step.maxSide, 'JPEG', step.quality, 0, null, false, {
      mode: 'contain',
      onlyScaleDown: true,
    });
    const base64 = await readFileBase64(resized.uri);
    if (base64.length <= MAX_DOCUMENT_BASE64) return { base64, sizeBytes: base64Bytes(base64) };
  }
  throw new DocumentTooLargeError();
}

/** Saves the metadata doc and its image doc together, under one id. */
export async function addTenancyDocument(input: {
  ownerId: string;
  tenancyId: string;
  label: string;
  photo: PickedDocumentPhoto;
}): Promise<string> {
  const label = input.label.trim();
  if (!label) throw new Error(t('docs.needName'));
  const db = firestoreDb();
  const metaCol = collection(db, 'tenancyDocuments');
  const id = doc(metaCol).id;
  const batch = writeBatch(db);
  batch.set(doc(metaCol, id), {
    ownerId: input.ownerId,
    tenancyId: input.tenancyId,
    label,
    mimeType: 'image/jpeg',
    sizeBytes: input.photo.sizeBytes,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(collection(db, 'tenancyDocumentFiles'), id), {
    ownerId: input.ownerId,
    tenancyId: input.tenancyId,
    data: input.photo.base64,
  });
  await batch.commit();
  return id;
}

/** The base64 JPEG for one document, or null if it's gone. */
export async function loadTenancyDocumentData(id: string): Promise<string | null> {
  const snap = await getDoc(tenancyDocumentFileRef(id));
  return snap.exists() ? (snap.data()?.data ?? null) : null;
}

export async function deleteTenancyDocument(id: string): Promise<void> {
  const batch = writeBatch(firestoreDb());
  batch.delete(tenancyDocumentFileRef(id));
  batch.delete(tenancyDocumentRef(id));
  await batch.commit();
}

/** Deletes every document photo of a tenancy — image docs first, metadata after. */
export async function deleteAllTenancyDocuments(ownerId: string, tenancyId: string): Promise<void> {
  const db = firestoreDb();
  for (const name of ['tenancyDocumentFiles', 'tenancyDocuments']) {
    const snap = await getDocs(
      query(collection(db, name), where('ownerId', '==', ownerId), where('tenancyId', '==', tenancyId)),
    );
    const refs = (snap?.docs ?? []).map(d => d.ref);
    for (let i = 0; i < refs.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      for (const ref of refs.slice(i, i + BATCH_SIZE)) batch.delete(ref);
      await batch.commit();
    }
  }
}

function safeFilename(label: string): string {
  const base = label.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-');
  return base || 'document';
}

/** Share sheet with the JPEG attached — "Save to device", Drive, WhatsApp, etc. */
export async function shareTenancyDocument(label: string, base64: string): Promise<void> {
  await RNShare.open({
    title: label,
    filename: safeFilename(label),
    url: `data:image/jpeg;base64,${base64}`,
    type: 'image/jpeg',
    failOnCancel: false,
    useInternalStorage: true,
  });
}
