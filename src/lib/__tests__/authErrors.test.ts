import { formatIndianPhone, friendlyAuthError } from '../authErrors';

describe('friendlyAuthError', () => {
  it('maps a known Firebase code to plain copy, never the raw developer message', () => {
    const err = Object.assign(new Error('[auth/invalid-verification-code] The multifactor verification code…'), {
      code: 'auth/invalid-verification-code',
    });
    const text = friendlyAuthError(err, 'fallback');
    expect(text).toBe("That code isn't right. Check the SMS and try again.");
    expect(text).not.toContain('multifactor');
  });

  it('calls out being offline', () => {
    expect(friendlyAuthError({ code: 'auth/network-request-failed' }, 'fallback')).toContain('offline');
  });

  it('falls back for unknown codes and non-errors', () => {
    expect(friendlyAuthError({ code: 'auth/something-new' }, 'fallback')).toBe('fallback');
    expect(friendlyAuthError('boom', 'fallback')).toBe('fallback');
    expect(friendlyAuthError(null, 'fallback')).toBe('fallback');
  });
});

describe('formatIndianPhone', () => {
  it('groups an Indian mobile number 5+5', () => {
    expect(formatIndianPhone('+919000000001')).toBe('+91 90000 00001');
  });
  it('leaves anything else untouched', () => {
    expect(formatIndianPhone('+14155550100')).toBe('+14155550100');
  });
});
