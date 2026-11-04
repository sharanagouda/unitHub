import type {
  DocumentData,
  FirestoreDataConverter,
  PartialWithFieldValue,
  QueryDocumentSnapshot,
  SetOptions,
  SnapshotOptions,
  WithFieldValue,
} from '@react-native-firebase/firestore';
import type { ZodType } from 'zod';

/**
 * Builds a Firestore converter from a zod schema.
 *
 * The document id lives in the Firestore path, never in the stored fields —
 * storing it twice is how it drifts. So it is injected from `snapshot.id` on
 * read, and stripped again on write.
 *
 * `schema.parse` is the only place a malformed document is caught: a doc
 * missing a field, or one written by an older schema version, throws here
 * instead of silently handing `undefined` to the rent engine.
 */
export function docConverter<T extends { id: string }>(
  schema: ZodType<T>,
): FirestoreDataConverter<T> {
  return {
    toFirestore(
      model: WithFieldValue<T> | PartialWithFieldValue<T>,
      _options?: SetOptions,
    ): WithFieldValue<DocumentData> | PartialWithFieldValue<DocumentData> {
      const rest: Record<string, unknown> = { ...(model as T) };
      delete rest.id;
      return rest as WithFieldValue<DocumentData>;
    },
    fromFirestore(
      snapshot: QueryDocumentSnapshot<DocumentData, DocumentData>,
      options?: SnapshotOptions,
    ): T {
      // 'estimate', not whatever `options` says (usually undefined): a doc
      // just written with serverTimestamp() reads back as `null` for that
      // field in the writer's own optimistic local snapshot, until the
      // server ack lands — `zTimestamp` rejects null, so any live
      // subscription open at write time (e.g. a unit list mounted behind
      // AddTenantScreen) would otherwise crash on its own just-created doc.
      // 'estimate' fills it with a client-clock Timestamp instead, which
      // settles to the real server value once the ack arrives.
      return schema.parse({ id: snapshot.id, ...snapshot.data({ ...options, serverTimestamps: 'estimate' }) });
    },
  };
}
