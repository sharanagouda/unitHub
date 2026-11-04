import { evaluateVoidPayment, type PaymentSnapshotForVoid } from './voidPayment';

const OWNER = 'owner1';

function payment(over: Partial<PaymentSnapshotForVoid> = {}): PaymentSnapshotForVoid {
  return {
    ownerId: OWNER,
    voided: false,
    ...over,
  };
}

describe('evaluateVoidPayment', () => {
  it('accepts a valid void of the owner’s own, not-yet-voided payment', () => {
    const decision = evaluateVoidPayment(OWNER, { reason: 'Entered against the wrong month' }, payment());
    expect(decision.ok).toBe(true);
  });

  it('rejects a nonexistent payment', () => {
    const decision = evaluateVoidPayment(OWNER, { reason: 'typo' }, null);
    expect(decision).toEqual({ ok: false, error: { code: 'not-found', message: expect.any(String) } });
  });

  it('rejects a caller who is not the payment’s owner', () => {
    const decision = evaluateVoidPayment('someone-else', { reason: 'typo' }, payment());
    expect(decision).toEqual({ ok: false, error: { code: 'permission-denied', message: expect.any(String) } });
  });

  it('rejects a payment that has already been voided', () => {
    const decision = evaluateVoidPayment(OWNER, { reason: 'typo' }, payment({ voided: true }));
    expect(decision).toEqual({ ok: false, error: { code: 'failed-precondition', message: expect.any(String) } });
  });

  it('rejects a blank reason', () => {
    const decision = evaluateVoidPayment(OWNER, { reason: '' }, payment());
    expect(decision).toEqual({ ok: false, error: { code: 'invalid-argument', message: expect.any(String) } });
  });

  it('rejects a whitespace-only reason', () => {
    const decision = evaluateVoidPayment(OWNER, { reason: '   ' }, payment());
    expect(decision).toEqual({ ok: false, error: { code: 'invalid-argument', message: expect.any(String) } });
  });
});
