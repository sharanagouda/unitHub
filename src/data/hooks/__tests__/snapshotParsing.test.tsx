import { act, create } from 'react-test-renderer';
import { onSnapshot } from '@react-native-firebase/firestore';
import { useCollection } from '../useCollection';
import { useDoc } from '../useDoc';

/** A doc whose converter (schema) rejects it on read. */
const bad = { id: 'bad', data: () => { throw new Error('schema mismatch'); } };
const good = (id: string) => ({ id, data: () => ({ id }) });

function capture<T>(useHook: () => T): { current: T | undefined } {
  const out: { current: T | undefined } = { current: undefined };
  function Probe() {
    out.current = useHook();
    return null;
  }
  act(() => {
    create(<Probe />);
  });
  return out;
}

describe('snapshot parsing never throws out of the listener', () => {
  it('useCollection skips a doc that fails its schema and keeps the rest', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.mocked(onSnapshot).mockImplementationOnce(((_q: unknown, _o: unknown, next: (s: unknown) => void) => {
      next({ docs: [good('a'), bad, good('b')], metadata: { fromCache: false } });
      return () => {};
    }) as never);
    const query = { path: 'x' } as never;
    const state = capture(() => useCollection(query));
    expect(state.current?.data).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(state.current?.error).toBeNull();
  });

  it('useDoc turns a doc that fails its schema into an error state', () => {
    jest.mocked(onSnapshot).mockImplementationOnce(((_r: unknown, _o: unknown, next: (s: unknown) => void) => {
      next({ exists: () => true, data: bad.data, metadata: { fromCache: false } });
      return () => {};
    }) as never);
    const ref = { path: 'x/bad' } as never;
    const state = capture(() => useDoc(ref));
    expect(state.current?.data).toBeNull();
    expect(state.current?.error?.message).toBe('schema mismatch');
  });
});
