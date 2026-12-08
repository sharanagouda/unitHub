import { userDocSchema } from '../user';

describe('userDocSchema', () => {
  it('parses a user with no roles yet', () => {
    const parsed = userDocSchema.parse({ id: 'tenant1', roles: [], phone: '+919876543210' });
    expect(parsed.roles).toEqual([]);
  });

  it('parses a user with both roles (owner who is also a tenant)', () => {
    const parsed = userDocSchema.parse({ id: 'u1', roles: ['owner', 'tenant'], phone: '+919876543210' });
    expect(parsed.roles).toEqual(['owner', 'tenant']);
  });

  it('rejects an unknown role', () => {
    expect(() => userDocSchema.parse({ id: 'u1', roles: ['admin'], phone: '+919876543210' })).toThrow();
  });

  it('rejects an empty phone', () => {
    expect(() => userDocSchema.parse({ id: 'u1', roles: [], phone: '' })).toThrow();
  });

  it('parses a user with no phone at all — an anonymous sign-in with no verified number', () => {
    const parsed = userDocSchema.parse({ id: 'u1', roles: ['owner'] });
    expect(parsed.phone).toBeUndefined();
  });

  it('parses a user with no recovery credential at all — a doc that predates the feature', () => {
    const parsed = userDocSchema.parse({ id: 'u1', roles: ['owner'] });
    expect(parsed.recoveryPhone).toBeUndefined();
    expect(parsed.recoveryPinHash).toBeUndefined();
    expect(parsed.recoveryPinSalt).toBeUndefined();
    expect(parsed.recoveryAttempts).toBeUndefined();
    expect(parsed.recoveryLockedUntil).toBeUndefined();
  });

  it('parses a user with a recovery credential set', () => {
    const parsed = userDocSchema.parse({
      id: 'u1',
      roles: ['owner'],
      recoveryPhone: '+919876543210',
      recoveryPinHash: 'abc123',
      recoveryPinSalt: 'def456',
      recoveryAttempts: 0,
      recoveryLockedUntil: null,
    });
    expect(parsed.recoveryPhone).toBe('+919876543210');
    expect(parsed.recoveryAttempts).toBe(0);
    expect(parsed.recoveryLockedUntil).toBeNull();
  });

  it('parses a locked-out recovery credential with a Timestamp-like recoveryLockedUntil', () => {
    const lockedUntil = { toDate: () => new Date('2026-04-01') };
    const parsed = userDocSchema.parse({
      id: 'u1',
      roles: ['owner'],
      recoveryPhone: '+919876543210',
      recoveryPinHash: 'abc123',
      recoveryPinSalt: 'def456',
      recoveryAttempts: 5,
      recoveryLockedUntil: lockedUntil,
    });
    expect(parsed.recoveryLockedUntil?.toDate()).toEqual(new Date('2026-04-01'));
  });

  it('parses a user with no timezoneOffsetMinutes at all — a doc that predates the field', () => {
    const parsed = userDocSchema.parse({ id: 'u1', roles: ['owner'] });
    expect(parsed.timezoneOffsetMinutes).toBeUndefined();
  });

  it('parses a user with a timezoneOffsetMinutes set', () => {
    const parsed = userDocSchema.parse({ id: 'u1', roles: ['owner'], timezoneOffsetMinutes: 240 });
    expect(parsed.timezoneOffsetMinutes).toBe(240);
  });
});
