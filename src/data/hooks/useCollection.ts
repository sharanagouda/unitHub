import { useEffect, useState } from 'react';
import { onSnapshot, type DocumentData, type Query } from '@react-native-firebase/firestore';
import { reportError } from '@lib/crashReporting';

export interface CollectionState<T> {
  data: T[];
  loading: boolean;
  error: Error | null;
  /** True when the latest snapshot came from the local cache, not the
   *  server — i.e. the device is offline (or hasn't reached the server yet)
   *  and `data` may be stale. */
  fromCache: boolean;
}

/**
 * Each doc goes through its converter's schema as it's read. A doc that
 * fails it (written by an older app version, hand-edited, …) is skipped —
 * thrown here, inside the snapshot callback, the error would be uncaught
 * and close the app in a release build.
 */
function parseDocs<T>(docs: ReadonlyArray<{ id: string; data: () => T }>): T[] {
  const out: T[] = [];
  for (const d of docs) {
    try {
      out.push(d.data());
    } catch (err) {
      reportError(err, 'unreadable doc in list');
    }
  }
  return out;
}

/**
 * Subscribes to a query (a collection ref from `@data/refs`, or a `query(...)`
 * built on top of one). Pass `null` to skip subscribing.
 *
 * Same caveat as `useDoc`: `query` is an effect dependency by identity, so a
 * query built with `where`/`orderBy` should be memoized by the caller or it
 * resubscribes on every render.
 */
export function useCollection<T extends DocumentData>(query: Query<T> | null): CollectionState<T> {
  const [state, setState] = useState<CollectionState<T>>({
    data: [],
    loading: query != null,
    error: null,
    fromCache: false,
  });

  useEffect(() => {
    if (!query) {
      setState({ data: [], loading: false, error: null, fromCache: false });
      return;
    }

    setState({ data: [], loading: true, error: null, fromCache: false });

    // includeMetadataChanges: re-emit when only `fromCache` flips (going
    // offline / coming back), not just when the data itself changes.
    return onSnapshot(
      query,
      { includeMetadataChanges: true },
      snapshot =>
        setState({
          data: parseDocs(snapshot.docs),
          loading: false,
          error: null,
          fromCache: snapshot.metadata.fromCache,
        }),
      error => setState({ data: [], loading: false, error, fromCache: false }),
    );
  }, [query]);

  return state;
}
