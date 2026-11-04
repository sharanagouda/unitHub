import { evaluateEndTenancy, type TenancySnapshotForEnd } from './endTenancy';

const NOW = new Date('2026-10-15T00:00:00Z');
const OWNER = 'owner1';

function tenancy(over: Partial<TenancySnapshotForEnd> = {}): TenancySnapshotForEnd {
  return {
    ownerId: OWNER,
    status: 'active',
    moveInDate: '2026-01-01',
    ...over,
  };
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

describe('evaluateEndTenancy', () => {
  it('accepts a valid move-out on the owner’s own active tenancy', () => {
    const decision = evaluateEndTenancy(OWNER, { moveOutDate: '2026-10-15', now: NOW }, tenancy());
    expect(decision.ok).toBe(true);
  });

  it('computes accessExpiresAt as exactly 365 days after moveOutDate', () => {
    const decision = evaluateEndTenancy(OWNER, { moveOutDate: '2026-10-15', now: NOW }, tenancy());
    if (!decision.ok) throw new Error('expected ok');
    const expected = new Date('2026-10-15T00:00:00Z').getTime() + 365 * MS_PER_DAY;
    expect(decision.accessExpiresAtMillis).toBe(expected);
  });

  it('rejects a nonexistent tenancy', () => {
    const decision = evaluateEndTenancy(OWNER, { moveOutDate: '2026-10-15', now: NOW }, null);
    expect(decision).toEqual({ ok: false, error: { code: 'not-found', message: expect.any(String) } });
  });

  it('rejects a caller who is not the tenancy’s owner', () => {
    const decision = evaluateEndTenancy('someone-else', { moveOutDate: '2026-10-15', now: NOW }, tenancy());
    expect(decision).toEqual({ ok: false, error: { code: 'permission-denied', message: expect.any(String) } });
  });

  it('rejects a tenancy that has already ended', () => {
    const decision = evaluateEndTenancy(
      OWNER,
      { moveOutDate: '2026-10-15', now: NOW },
      tenancy({ status: 'ended' }),
    );
    expect(decision).toEqual({ ok: false, error: { code: 'failed-precondition', message: expect.any(String) } });
  });

  it('rejects a malformed moveOutDate', () => {
    const decision = evaluateEndTenancy(OWNER, { moveOutDate: '15-10-2026', now: NOW }, tenancy());
    expect(decision).toEqual({ ok: false, error: { code: 'invalid-argument', message: expect.any(String) } });
  });

  it('rejects a moveOutDate before moveInDate', () => {
    const decision = evaluateEndTenancy(
      OWNER,
      { moveOutDate: '2025-12-31', now: NOW },
      tenancy({ moveInDate: '2026-01-01' }),
    );
    expect(decision).toEqual({ ok: false, error: { code: 'invalid-argument', message: expect.any(String) } });
  });

  it('accepts a moveOutDate equal to moveInDate (left the same day)', () => {
    const decision = evaluateEndTenancy(
      OWNER,
      { moveOutDate: '2026-01-01', now: NOW },
      tenancy({ moveInDate: '2026-01-01' }),
    );
    expect(decision.ok).toBe(true);
  });
});
