import { useEffect, useState } from 'react';
import { onSnapshot, type DocumentData, type Query } from '@react-native-firebase/firestore';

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
          data: snapshot.docs.map(d => d.data()),
          loading: false,
          error: null,
          fromCache: snapshot.metadata.fromCache,
        }),
      error => setState({ data: [], loading: false, error, fromCache: false }),
    );
  }, [query]);

  return state;
}
