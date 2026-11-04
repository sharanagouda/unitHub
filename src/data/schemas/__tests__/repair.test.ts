import { repairDocSchema } from '../repair';

const fakeTimestamp = (d: string) => ({ toDate: () => new Date(d) });

function rawRepair(over: Record<string, unknown> = {}) {
  return {
    id: 'r1',
    ownerId: 'owner1',
    tenancyId: 't1',
    unitId: 'unit1',
    tenantUserId: 'tenant1',
    accessExpiresAt: null,
    reportedByUid: 'tenant1',
    title: 'Leaking bathroom tap',
    photoUrls: [],
    status: 'open',
    reportedAt: fakeTimestamp('2026-10-18'),
    completedAt: null,
    completedBy: null,
    expenseId: null,
    ...over,
  };
}

describe('repairDocSchema', () => {
  it('parses a well-formed open repair', () => {
    const parsed = repairDocSchema.parse(rawRepair());
    expect(parsed.title).toBe('Leaking bathroom tap');
    expect(parsed.status).toBe('open');
  });

  it('parses a completed repair with an expense link', () => {
    const parsed = repairDocSchema.parse(
      rawRepair({
        status: 'completed',
        completedAt: fakeTimestamp('2026-10-20'),
        completedBy: 'owner',
        expenseId: 'exp1',
      }),
    );
    expect(parsed.completedBy).toBe('owner');
    expect(parsed.expenseId).toBe('exp1');
  });

  it('rejects an empty title', () => {
    expect(() => repairDocSchema.parse(rawRepair({ title: '' }))).toThrow();
  });

  it('rejects an unknown status', () => {
    expect(() => repairDocSchema.parse(rawRepair({ status: 'in-progress' }))).toThrow();
  });

  it('rejects an unknown completedBy value', () => {
    expect(() => repairDocSchema.parse(rawRepair({ completedBy: 'contractor' }))).toThrow();
  });

  it('accepts explicit null for every nullable field', () => {
    expect(() =>
      repairDocSchema.parse(rawRepair({ tenantUserId: null, accessExpiresAt: null, completedAt: null, completedBy: null, expenseId: null })),
    ).not.toThrow();
  });

  it('rejects a missing reportedAt', () => {
    const raw = rawRepair();
    delete (raw as Record<string, unknown>).reportedAt;
    expect(() => repairDocSchema.parse(raw)).toThrow();
  });

  it('accepts up to 5 photoUrls', () => {
    const parsed = repairDocSchema.parse(rawRepair({ photoUrls: ['a', 'b', 'c', 'd', 'e'] }));
    expect(parsed.photoUrls).toHaveLength(5);
  });

  it('rejects more than 5 photoUrls', () => {
    expect(() => repairDocSchema.parse(rawRepair({ photoUrls: ['a', 'b', 'c', 'd', 'e', 'f'] }))).toThrow();
  });
});
