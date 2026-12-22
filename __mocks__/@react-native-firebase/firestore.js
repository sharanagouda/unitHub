/**
 * Manual Jest mock — see auth.js in this directory for why.
 *
 * Every ref/query this produces carries a `.path` (the collection path,
 * e.g. "tenancies") and, for a `query()` result, `.constraints` (the
 * `where()`/`orderBy()` descriptors) — not because real Firestore refs look
 * like this, but so a test's `onSnapshot` mock can tell which subscription
 * is which and route fake data accordingly. See
 * src/features/testUtils/fakeFirestore.ts.
 */
function makeRef(path, extra = {}) {
  const ref = { path, ...extra };
  ref.withConverter = jest.fn(() => ref);
  return ref;
}

let autoIdSeq = 0;

module.exports = {
  getFirestore: jest.fn(() => ({})),
  connectFirestoreEmulator: jest.fn(),
  collection: jest.fn((_db, path) => makeRef(path, { type: 'collection' })),
  // Called as doc(collectionRef, id) everywhere but AddTenantScreen, which
  // omits id for an auto-generated one — mirrored here with a counter so
  // each call still gets a distinct, stable-within-a-test path. `.id` is
  // set explicitly (real Firestore's DocumentReference always carries one)
  // — more than one screen reads it back off an auto-generated ref (e.g.
  // AddUnitScreen linking a new meter's id onto the unit it's creating).
  doc: jest.fn((parentRef, id) => {
    const docId = id ?? `auto-id-${++autoIdSeq}`;
    return makeRef(`${parentRef.path}/${docId}`, { type: 'document', id: docId });
  }),
  where: jest.fn((field, op, value) => ({ field, op, value })),
  orderBy: jest.fn((field, direction = 'asc') => ({ field, direction })),
  query: jest.fn((ref, ...constraints) => makeRef(ref.path, { type: 'query', constraints })),
  getDoc: jest.fn(() => Promise.resolve({ exists: () => false, data: () => undefined })),
  getDocs: jest.fn(() => Promise.resolve({ docs: [] })),
  setDoc: jest.fn(() => Promise.resolve()),
  updateDoc: jest.fn(() => Promise.resolve()),
  deleteDoc: jest.fn(() => Promise.resolve()),
  writeBatch: jest.fn(() => ({
    set: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    commit: jest.fn(() => Promise.resolve()),
  })),
  serverTimestamp: jest.fn(() => ({ __mockFieldValue: 'serverTimestamp' })),
  arrayUnion: jest.fn((...values) => ({ __mockFieldValue: 'arrayUnion', values })),
  onSnapshot: jest.fn(() => () => {}),
  // A real Timestamp also carries toDate()/seconds/etc., but nothing under
  // test reads those back off a value it just constructed client-side
  // (accessExpiresAt computed in AddTenantScreen) — this is enough to not
  // throw and to be inspectable via toHaveBeenCalledWith(expect.anything()).
  Timestamp: {
    fromDate: jest.fn(date => ({ __mockTimestamp: true, toDate: () => date })),
    fromMillis: jest.fn(ms => ({ __mockTimestamp: true, toDate: () => new Date(ms) })),
  },
};
