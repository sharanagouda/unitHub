import { z } from 'zod';
import type { DocumentData, QueryDocumentSnapshot, SnapshotOptions } from '@react-native-firebase/firestore';
import { docConverter } from '../converter';
import { zTimestamp } from '../schemas/primitives';

const widgetSchema = z.object({ id: z.string(), name: z.string() });

function fakeSnapshot(id: string, data: DocumentData): QueryDocumentSnapshot<DocumentData, DocumentData> {
  return { id, data: () => data } as QueryDocumentSnapshot<DocumentData, DocumentData>;
}

/** A field holding a real server-written value lets `data(options)` behave
 *  like Firestore actually does for a pending serverTimestamp() field:
 *  `null` unless `serverTimestamps: 'estimate'` is requested. */
function fakePendingTimestampSnapshot(id: string): QueryDocumentSnapshot<DocumentData, DocumentData> {
  return {
    id,
    data: (options?: SnapshotOptions) =>
      options?.serverTimestamps === 'estimate'
        ? { name: 'Widget', createdAt: { toDate: () => new Date() } }
        : { name: 'Widget', createdAt: null },
  } as unknown as QueryDocumentSnapshot<DocumentData, DocumentData>;
}

describe('docConverter', () => {
  const converter = docConverter(widgetSchema);

  it('injects the snapshot id into the parsed document', () => {
    const parsed = converter.fromFirestore(fakeSnapshot('w1', { name: 'Widget' }));
    expect(parsed).toEqual({ id: 'w1', name: 'Widget' });
  });

  it('rejects a document that fails schema validation', () => {
    expect(() => converter.fromFirestore(fakeSnapshot('w1', { name: 42 }))).toThrow();
  });

  it('strips id before writing, since it belongs only in the path', () => {
    const written = converter.toFirestore({ id: 'w1', name: 'Widget' });
    expect(written).toEqual({ name: 'Widget' });
    expect(written).not.toHaveProperty('id');
  });

  it('does not crash on a doc whose serverTimestamp() field has not been acked by the server yet', () => {
    // Without requesting an estimate, Firestore hands back `null` for a
    // pending serverTimestamp() field in the writer's own optimistic local
    // snapshot — e.g. a tenancy just created by AddTenantScreen, read back
    // by a still-mounted list's live subscription before the ack lands.
    // zTimestamp rejects null; docConverter must ask for 'estimate' so this
    // never actually reaches the schema as null.
    const withTimestamp = z.object({ id: z.string(), name: z.string(), createdAt: zTimestamp });
    const converterWithTimestamp = docConverter(withTimestamp);
    expect(() => converterWithTimestamp.fromFirestore(fakePendingTimestampSnapshot('w1'))).not.toThrow();
  });
});
