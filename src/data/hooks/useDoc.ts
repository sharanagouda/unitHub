import { useEffect, useState } from 'react';
import { onSnapshot, type DocumentData, type DocumentReference } from '@react-native-firebase/firestore';

export interface DocState<T> {
  data: T | null;
  loading: boolean;
  error: Error | null;
  /** True when the latest snapshot came from the local cache, not the
   *  server — i.e. the device is offline (or hasn't reached the server yet)
   *  and `data` may be stale. */
  fromCache: boolean;
}

/**
 * Subscribes to a single document. Pass `null` to skip subscribing (e.g.
 * while a parent id isn't known yet).
 *
 * `ref` is an effect dependency by identity — the ref builders in
 * `@data/refs` return a new reference on every call, so callers doing
 * conditional or computed lookups should memoize the ref (`useMemo`) rather
 * than constructing it inline on every render.
 */
export function useDoc<T extends DocumentData>(ref: DocumentReference<T> | null): DocState<T> {
  const [state, setState] = useState<DocState<T>>({
    data: null,
    loading: ref != null,
    error: null,
    fromCache: false,
  });

  useEffect(() => {
    if (!ref) {
      setState({ data: null, loading: false, error: null, fromCache: false });
      return;
    }

    setState({ data: null, loading: true, error: null, fromCache: false });

    // includeMetadataChanges: see useCollection.
    return onSnapshot(
      ref,
      { includeMetadataChanges: true },
      snapshot =>
        setState({
          data: snapshot.exists() ? snapshot.data() : null,
          loading: false,
          error: null,
          fromCache: snapshot.metadata.fromCache,
        }),
      error => setState({ data: null, loading: false, error, fromCache: false }),
    );
  }, [ref]);

  return state;
}
