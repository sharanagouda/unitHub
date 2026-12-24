import { deleteUser, getAuth, reauthenticateWithCredential, signOut } from '@react-native-firebase/auth';
import { getDocs, updateDoc, where, writeBatch } from '@react-native-firebase/firestore';
import { OWNER_COLLECTIONS, selfDeleteAccount } from '@lib/selfDeleteAccount';

const fakeAuth = { currentUser: { uid: 'owner1' } as { uid: string; email?: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

type Batch = { delete: jest.Mock; commit: jest.Mock };
function trackBatches(): Batch[] {
  const batches: Batch[] = [];
  jest.mocked(writeBatch).mockImplementation(() => {
    const b = { set: jest.fn(), update: jest.fn(), delete: jest.fn(), commit: jest.fn(() => Promise.resolve()) };
    batches.push(b);
    return b as unknown as ReturnType<typeof writeBatch>;
  });
  return batches;
}

/** Each getDocs() call returns `n` fake docs whose ref names the query's collection. */
function docsPerQuery(n: number) {
  jest.mocked(getDocs).mockImplementation(((q: { path: string }) =>
    Promise.resolve({
      docs: Array.from({ length: n }, (_, i) => ({ ref: { path: `${q.path}/${i}` } })),
    })) as unknown as typeof getDocs);
}

describe('selfDeleteAccount (free-plan account deletion)', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'owner1' };
  });

  it('flags the user doc first, before deleting anything', async () => {
    const order: string[] = [];
    jest.mocked(updateDoc).mockImplementation((() => {
      order.push('flag');
      return Promise.resolve();
    }) as unknown as typeof updateDoc);
    jest.mocked(getDocs).mockImplementation((() => {
      order.push('query');
      return Promise.resolve({ docs: [] });
    }) as unknown as typeof getDocs);
    trackBatches();

    await selfDeleteAccount();

    expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { deletionRequested: true });
    expect(order[0]).toBe('flag');
  });

  it("queries every owner collection by ownerId, plus the user's personal expenses", async () => {
    docsPerQuery(0);
    trackBatches();
    await selfDeleteAccount();

    for (const c of OWNER_COLLECTIONS) {
      expect(getDocs).toHaveBeenCalledWith(expect.objectContaining({ path: c }));
    }
    expect(getDocs).toHaveBeenCalledWith(expect.objectContaining({ path: 'personalExpenses' }));
    expect(where).toHaveBeenCalledWith('ownerId', '==', 'owner1');
    expect(where).toHaveBeenCalledWith('tenantUserId', '==', 'owner1');
    // "Rent I pay" records (DECISIONS #20)
    expect(getDocs).toHaveBeenCalledWith(expect.objectContaining({ path: 'myRentals' }));
    expect(getDocs).toHaveBeenCalledWith(expect.objectContaining({ path: 'notes' }));
    expect(getDocs).toHaveBeenCalledWith(expect.objectContaining({ path: 'myRentPayments' }));
    // Tenant document photos (DECISIONS #22)
    expect(getDocs).toHaveBeenCalledWith(expect.objectContaining({ path: 'tenancyDocuments' }));
    expect(getDocs).toHaveBeenCalledWith(expect.objectContaining({ path: 'tenancyDocumentFiles' }));
    // Notices to tenants (DECISIONS #28)
    expect(getDocs).toHaveBeenCalledWith(expect.objectContaining({ path: 'notices' }));
    expect(where).toHaveBeenCalledWith('userId', '==', 'owner1');
  });

  it('deletes all found docs in batches of at most 400, then the user doc last, then the login', async () => {
    docsPerQuery(40); // 19 queries × 40 = 760 docs → 2 data batches
    const batches = trackBatches();
    await selfDeleteAccount();

    expect(batches).toHaveLength(3);
    expect(batches[0]!.delete).toHaveBeenCalledTimes(400);
    expect(batches[1]!.delete).toHaveBeenCalledTimes(360);
    const last = batches[2]!;
    expect(last.delete).toHaveBeenCalledTimes(1);
    expect(last.delete.mock.calls[0]![0]).toMatchObject({ path: 'users/owner1' });
    expect(deleteUser).toHaveBeenCalled();
    expect(signOut).toHaveBeenCalled();
  });

  it('still signs out when Firebase refuses to delete the anonymous login', async () => {
    docsPerQuery(0);
    trackBatches();
    jest.mocked(deleteUser).mockRejectedValueOnce(new Error('auth/requires-recent-login'));
    await expect(selfDeleteAccount()).resolves.toBeUndefined();
    expect(signOut).toHaveBeenCalled();
  });

  it('fails without touching anything when nobody is signed in', async () => {
    fakeAuth.currentUser = null;
    await expect(selfDeleteAccount()).rejects.toThrow('Not signed in.');
    expect(updateDoc).not.toHaveBeenCalled();
  });

  describe('email account', () => {
    beforeEach(() => {
      fakeAuth.currentUser = { uid: 'owner1', email: 'me@example.com' };
    });

    it('refuses without a password, touching nothing', async () => {
      await expect(selfDeleteAccount()).rejects.toThrow('Enter your password');
      expect(updateDoc).not.toHaveBeenCalled();
    });

    it('checks the password before deleting anything; a wrong one changes nothing', async () => {
      jest.mocked(reauthenticateWithCredential).mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'auth/wrong-password' }));
      await expect(selfDeleteAccount('nope')).rejects.toMatchObject({ code: 'auth/wrong-password' });
      expect(updateDoc).not.toHaveBeenCalled();
      expect(deleteUser).not.toHaveBeenCalled();
    });

    it('re-authenticates, deletes the data, then must delete the login', async () => {
      docsPerQuery(0);
      trackBatches();
      await selfDeleteAccount('secret1');
      expect(reauthenticateWithCredential).toHaveBeenCalledWith(
        fakeAuth.currentUser,
        expect.objectContaining({ email: 'me@example.com', password: 'secret1' }),
      );
      expect(deleteUser).toHaveBeenCalled();
      expect(signOut).toHaveBeenCalled();
    });

    it('surfaces a login-deletion failure instead of hiding it', async () => {
      docsPerQuery(0);
      trackBatches();
      jest.mocked(deleteUser).mockRejectedValueOnce(new Error('boom'));
      await expect(selfDeleteAccount('secret1')).rejects.toThrow('boom');
    });
  });
});
