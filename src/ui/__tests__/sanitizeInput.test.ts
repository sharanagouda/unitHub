import { sanitizeDecimal, sanitizeDigits } from '../sanitizeInput';

describe('sanitizeDigits', () => {
  it('strips letters and symbols, keeping only digits', () => {
    expect(sanitizeDigits('a1b2c3')).toBe('123');
    expect(sanitizeDigits('98765-43210')).toBe('9876543210');
  });

  it('leaves a plain digit string unchanged', () => {
    expect(sanitizeDigits('123456')).toBe('123456');
  });

  it('returns empty for input with no digits', () => {
    expect(sanitizeDigits('abc')).toBe('');
  });
});

describe('sanitizeDecimal', () => {
  it('strips letters and symbols other than a decimal point', () => {
    expect(sanitizeDecimal('₹18,000')).toBe('18000');
    expect(sanitizeDecimal('abc500xyz')).toBe('500');
  });

  it('keeps a single decimal point', () => {
    expect(sanitizeDecimal('500.50')).toBe('500.50');
  });

  it('drops every decimal point after the first', () => {
    expect(sanitizeDecimal('5.0.0.5')).toBe('5.005');
  });

  it('allows a leading decimal point', () => {
    expect(sanitizeDecimal('.5')).toBe('.5');
  });

  it('returns empty for input with no digits or dots', () => {
    expect(sanitizeDecimal('abc')).toBe('');
  });
});
