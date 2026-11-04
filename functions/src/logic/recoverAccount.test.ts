import { evaluateRecoverAccount, nextAttemptState, MAX_ATTEMPTS, type RecoveryCredentialSnapshot } from './recoverAccount';

const NOW = new Date('2026-09-15T00:00:00Z');

function credential(over: Partial<RecoveryCredentialSnapshot> = {}): RecoveryCredentialSnapshot {
  return { attempts: 0, lockedUntil: null, ...over };
}

describe('evaluateRecoverAccount', () => {
  it('accepts a matching PIN on a not-locked-out credential', () => {
    const decision = evaluateRecoverAccount({ pinMatches: true, now: NOW }, credential());
    expect(decision.ok).toBe(true);
  });

  it('rejects when no phone matched — same generic message as a wrong PIN', () => {
    const decision = evaluateRecoverAccount({ pinMatches: false, now: NOW }, null);
    expect(decision).toEqual({
      ok: false,
      error: { code: 'permission-denied', message: 'Phone number or PIN is incorrect.' },
    });
  });

  it('rejects a wrong PIN on an existing, unlocked credential with the same generic message', () => {
    const decision = evaluateRecoverAccount({ pinMatches: false, now: NOW }, credential());
    expect(decision).toEqual({
      ok: false,
      error: { code: 'permission-denied', message: 'Phone number or PIN is incorrect.' },
    });
  });

  it('rejects with a distinct message while still locked out, even with the right PIN', () => {
    const decision = evaluateRecoverAccount(
      { pinMatches: true, now: NOW },
      credential({ lockedUntil: new Date('2026-09-15T00:10:00Z') }), // 10 min after NOW
    );
    expect(decision).toEqual({
      ok: false,
      error: { code: 'resource-exhausted', message: expect.any(String) },
    });
  });

  it('accepts once the lockout window has passed', () => {
    const decision = evaluateRecoverAccount(
      { pinMatches: true, now: NOW },
      credential({ lockedUntil: new Date('2026-09-14T00:00:00Z') }), // before NOW
    );
    expect(decision.ok).toBe(true);
  });
});

describe('nextAttemptState', () => {
  it('increments attempts without locking before the threshold', () => {
    expect(nextAttemptState(0, NOW)).toEqual({ attempts: 1, lockedUntil: null });
    expect(nextAttemptState(MAX_ATTEMPTS - 2, NOW)).toEqual({ attempts: MAX_ATTEMPTS - 1, lockedUntil: null });
  });

  it('locks out and resets the counter once it hits MAX_ATTEMPTS', () => {
    const result = nextAttemptState(MAX_ATTEMPTS - 1, NOW);
    expect(result.attempts).toBe(0);
    expect(result.lockedUntil).toEqual(new Date(NOW.getTime() + 15 * 60 * 1000));
  });
});
