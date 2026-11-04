import { evaluateRedeemLinkCode, type TenancySnapshotForRedeem } from './redeemLinkCode';

const NOW = new Date('2026-09-15T00:00:00Z');

function tenancy(over: Partial<TenancySnapshotForRedeem> = {}): TenancySnapshotForRedeem {
  return {
    ownerId: 'owner1',
    status: 'active',
    tenantUserId: null,
    linkCodeExpiresAt: new Date('2026-09-17T00:00:00Z'), // 2 days after NOW
    ...over,
  };
}

describe('evaluateRedeemLinkCode', () => {
  it('accepts a valid, unexpired, unclaimed tenancy', () => {
    const decision = evaluateRedeemLinkCode({ now: NOW }, tenancy());
    expect(decision.ok).toBe(true);
  });

  it('rejects when no tenancy matched the code', () => {
    const decision = evaluateRedeemLinkCode({ now: NOW }, null);
    expect(decision).toEqual({ ok: false, error: { code: 'not-found', message: expect.any(String) } });
  });

  it('rejects an ended tenancy', () => {
    const decision = evaluateRedeemLinkCode({ now: NOW }, tenancy({ status: 'ended' }));
    expect(decision).toEqual({ ok: false, error: { code: 'failed-precondition', message: expect.any(String) } });
  });

  it('accepts an already-claimed tenancy — a re-link, not a double-claim (the code itself is cleared on redemption, so a stale code can never reach here)', () => {
    const decision = evaluateRedeemLinkCode({ now: NOW }, tenancy({ tenantUserId: 'someone-else' }));
    expect(decision.ok).toBe(true);
  });

  it('rejects an expired code', () => {
    const decision = evaluateRedeemLinkCode(
      { now: NOW },
      tenancy({ linkCodeExpiresAt: new Date('2026-09-14T00:00:00Z') }), // 1 day before NOW
    );
    expect(decision).toEqual({ ok: false, error: { code: 'failed-precondition', message: expect.any(String) } });
  });

  it('rejects a tenancy with no code expiry at all', () => {
    const decision = evaluateRedeemLinkCode({ now: NOW }, tenancy({ linkCodeExpiresAt: null }));
    expect(decision).toEqual({ ok: false, error: { code: 'failed-precondition', message: expect.any(String) } });
  });

  describe('one active owner at a time', () => {
    it('rejects a redeem when the caller is already active under a different owner', () => {
      const decision = evaluateRedeemLinkCode(
        { now: NOW, existingActiveOwnerIds: ['owner2'] },
        tenancy({ ownerId: 'owner1' }),
      );
      expect(decision).toEqual({ ok: false, error: { code: 'failed-precondition', message: expect.any(String) } });
    });

    it('accepts a second active unit under the SAME owner', () => {
      const decision = evaluateRedeemLinkCode(
        { now: NOW, existingActiveOwnerIds: ['owner1'] },
        tenancy({ ownerId: 'owner1' }),
      );
      expect(decision.ok).toBe(true);
    });

    it('is unaffected when existingActiveOwnerIds is omitted entirely', () => {
      const decision = evaluateRedeemLinkCode({ now: NOW }, tenancy());
      expect(decision.ok).toBe(true);
    });
  });
});
