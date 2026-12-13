import { isValidPan, sanitizePan } from '@domain/pan';

describe('PAN', () => {
  it('sanitizes to uppercase letters and digits, max 10', () => {
    expect(sanitizePan('abcde 1234-f99')).toBe('ABCDE1234F');
  });

  it('validates the AAAAA9999A shape', () => {
    expect(isValidPan('ABCDE1234F')).toBe(true);
    expect(isValidPan('ABCD1234F')).toBe(false);
    expect(isValidPan('ABCDE12345')).toBe(false);
    expect(isValidPan('')).toBe(false);
  });
});
