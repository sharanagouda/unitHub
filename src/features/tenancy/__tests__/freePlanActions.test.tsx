import { getAuth } from '@react-native-firebase/auth';
import { getDoc, getDocs, writeBatch } from '@react-native-firebase/firestore';
import { createLinkCodeDirect, endTenancyDirect, redeemLinkCodeDirect, voidPaymentDirect } from '@lib/freePlanActions';
import { Timestamp } from '@react-native-firebase/firestore';

const fakeAuth = { currentUser: { uid: 'owner1' } as { uid: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

type Batch = { set: jest.Mock; update: jest.Mock; delete: jest.Mock; commit: jest.Mock };
function trackBatches(): Batch[] {
  const batches: Batch[] = [];
  jest.mocked(writeBatch).mockImplementation(() => {
    const b = { set: jest.fn(), update: jest.fn(), delete: jest.fn(), commit: jest.fn(() => Promise.resolve()) };
    batches.push(b);
    return b as unknown as ReturnType<typeof writeBatch>;
  });
  return batches;
}
function existing(data: Record<string, unknown> | undefined) {
  jest.mocked(getDoc).mockResolvedValue({ exists: () => !!data, data: () => data } as never);
}

beforeEach(() => {
  fakeAuth.currentUser = { uid: 'owner1' };
});

describe('endTenancyDirect', () => {
  const TENANCY = { ownerId: 'owner1', status: 'active', moveInDate: '2026-01-01' };

  it('stamps every period and payment, then ends the tenancy last', async () => {
    existing(TENANCY);
    jest.mocked(getDocs).mockImplementation(((q: { path: string }) =>
      Promise.resolve({ docs: [{ ref: { path: `${q.path}/a` } }, { ref: { path: `${q.path}/b` } }] })) as never);
    const batches = trackBatches();
    await endTenancyDirect('t1', '2026-12-31');

    expect(batches).toHaveLength(4);
    expect(batches[0]!.update).toHaveBeenCalledTimes(4);
    const [, tenancyUpdate] = batches[1]!.update.mock.calls[0]!;
    expect(tenancyUpdate).toMatchObject({ status: 'ended', moveOutDate: '2026-12-31' });
    // ~12 months of read access for the tenant (HRA receipts).
    expect(tenancyUpdate.accessExpiresAt.toDate().toISOString().slice(0, 10)).toBe('2027-12-31');
    // Then the tenant's document photos are deleted — image docs, then metadata (DECISIONS #22).
    expect(batches[2]!.delete.mock.calls.map(c => c[0].path)).toEqual(['tenancyDocumentFiles/a', 'tenancyDocumentFiles/b']);
    expect(batches[3]!.delete.mock.calls.map(c => c[0].path)).toEqual(['tenancyDocuments/a', 'tenancyDocuments/b']);
  });

  it('still ends the tenancy if deleting the documents fails', async () => {
    existing(TENANCY);
    let call = 0;
    jest.mocked(getDocs).mockImplementation((() =>
      ++call <= 2 ? Promise.resolve({ docs: [] }) : Promise.reject(new Error('offline'))) as never);
    const batches = trackBatches();
    await expect(endTenancyDirect('t1', '2026-12-31')).resolves.toBeUndefined();
    expect(batches[0]!.update.mock.calls[0]![1]).toMatchObject({ status: 'ended' });
  });

  it.each([
    [undefined, '2026-12-31', 'no longer exists'],
    [{ ...TENANCY, ownerId: 'someone' }, '2026-12-31', 'not your tenancy'],
    [{ ...TENANCY, status: 'ended' }, '2026-12-31', 'already ended'],
    [TENANCY, '2025-12-31', 'before move-in'],
    [TENANCY, '31/12/2026', 'valid move-out date'],
  ])('refuses %#', async (tenancy, date, message) => {
    existing(tenancy);
    const batches = trackBatches();
    await expect(endTenancyDirect('t1', date)).rejects.toThrow(message);
    expect(batches).toHaveLength(0);
  });
});

describe('voidPaymentDirect', () => {
  it('marks the payment voided with the reason and the owner', async () => {
    existing({ ownerId: 'owner1' });
    const batches = trackBatches();
    await voidPaymentDirect('p1', '  Entered twice ');
    expect(batches[0]!.update.mock.calls[0]![1]).toMatchObject({ voided: true, voidReason: 'Entered twice', voidedBy: 'owner1' });
  });

  it.each([
    [undefined, 'x', 'no longer exists'],
    [{ ownerId: 'someone' }, 'x', 'not your payment'],
    [{ ownerId: 'owner1', voided: true }, 'x', 'already been voided'],
    [{ ownerId: 'owner1' }, '   ', 'reason is required'],
  ])('refuses %#', async (payment, reason, message) => {
    existing(payment);
    const batches = trackBatches();
    await expect(voidPaymentDirect('p1', reason)).rejects.toThrow(message);
    expect(batches).toHaveLength(0);
  });
});

describe('createLinkCodeDirect (DECISIONS #24)', () => {
  it('writes an 8-character code doc and stamps it on the tenancy, replacing the old one', async () => {
    jest.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => ({ ownerId: 'owner1', status: 'active', linkCode: 'OLDCODE2' }),
    } as never);
    const batches = trackBatches();
    const { code } = await createLinkCodeDirect('t1');
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    const b = batches[0]!;
    expect(b.delete.mock.calls[0]![0].path).toBe('linkCodes/OLDCODE2');
    expect(b.set.mock.calls[0]![0].path).toBe(`linkCodes/${code}`);
    expect(b.set.mock.calls[0]![1]).toMatchObject({ ownerId: 'owner1', tenancyId: 't1' });
    expect(b.update.mock.calls[0]![1]).toMatchObject({ linkCode: code });
  });

  it.each([
    [undefined, 'no longer exists'],
    [{ ownerId: 'someone', status: 'active' }, 'not your tenancy'],
    [{ ownerId: 'owner1', status: 'ended' }, 'current tenancy'],
  ])('refuses %#', async (tenancy, message) => {
    existing(tenancy);
    const batches = trackBatches();
    await expect(createLinkCodeDirect('t1')).rejects.toThrow(message);
    expect(batches).toHaveLength(0);
  });
});

describe('redeemLinkCodeDirect (DECISIONS #24)', () => {
  const inHours = (h: number) => Timestamp.fromMillis(Date.now() + h * 3600_000);
  function docsBy(path: string, data: Record<string, unknown> | undefined) {
    return (ref: { path: string }) =>
      Promise.resolve(ref.path === path ? { exists: () => !!data, data: () => data } : { exists: () => true, data: () => ({ roles: [] }) });
  }

  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'tenant1' };
  });

  it('links the tenancy and consumes the code, adds the tenant role, then backfills rent records', async () => {
    jest.mocked(getDoc).mockImplementation(docsBy('linkCodes/ABCD2345', { ownerId: 'owner1', tenancyId: 't1', expiresAt: inHours(1) }) as never);
    jest.mocked(getDocs).mockImplementation(((q: { path: string }) =>
      Promise.resolve({
        docs: q.path === 'tenancies' ? [] : [{ id: 'x', ref: { path: `${q.path}/x` }, data: () => ({ tenantUserId: null }) }],
      })) as never);
    const batches = trackBatches();
    await expect(redeemLinkCodeDirect(' abcd2345 ')).resolves.toEqual({ tenancyId: 't1' });

    const [claim, roles, backfill] = batches;
    expect(claim!.update.mock.calls[0]![0].path).toBe('tenancies/t1');
    expect(claim!.update.mock.calls[0]![1]).toMatchObject({ tenantUserId: 'tenant1', linkCode: null, linkCodeExpiresAt: null });
    expect(claim!.delete.mock.calls[0]![0].path).toBe('linkCodes/ABCD2345');
    expect(roles!.update.mock.calls[0]![1]).toEqual({ roles: ['tenant'] });
    expect(backfill!.update).toHaveBeenCalledTimes(2);
    expect(backfill!.update.mock.calls[0]![1]).toEqual({ tenantUserId: 'tenant1' });
  });

  it('refuses an unknown, short or expired code without writing', async () => {
    const batches = trackBatches();
    await expect(redeemLinkCodeDirect('ABC')).rejects.toThrow('not valid');
    jest.mocked(getDoc).mockImplementation(docsBy('linkCodes/ABCD2345', undefined) as never);
    await expect(redeemLinkCodeDirect('ABCD2345')).rejects.toThrow('not valid');
    jest.mocked(getDoc).mockImplementation(docsBy('linkCodes/ABCD2345', { ownerId: 'o', tenancyId: 't1', expiresAt: inHours(-1) }) as never);
    await expect(redeemLinkCodeDirect('ABCD2345')).rejects.toThrow('expired');
    expect(batches).toHaveLength(0);
  });

  it('refuses when already the active tenant of a different owner', async () => {
    jest.mocked(getDoc).mockImplementation(docsBy('linkCodes/ABCD2345', { ownerId: 'owner1', tenancyId: 't1', expiresAt: inHours(1) }) as never);
    jest.mocked(getDocs).mockResolvedValue({ docs: [{ id: 't9', data: () => ({ status: 'active', ownerId: 'owner2' }) }] } as never);
    const batches = trackBatches();
    await expect(redeemLinkCodeDirect('ABCD2345')).rejects.toThrow('different owner');
    expect(batches).toHaveLength(0);
  });
});
