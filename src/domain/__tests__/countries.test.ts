import { COUNTRIES, COUNTRY_CODES, DEFAULT_COUNTRY, resolveCountry, type CountryCode } from '../countries';

describe('countries', () => {
  it('has a COUNTRIES entry for every code in COUNTRY_CODES, and vice versa', () => {
    expect(Object.keys(COUNTRIES).sort()).toEqual([...COUNTRY_CODES].sort());
  });

  it('keys every CountryConfig under its own code', () => {
    for (const code of COUNTRY_CODES) {
      expect(COUNTRIES[code].code).toBe(code);
    }
  });

  it('gives every country a non-empty calling code and at least one phone digit group', () => {
    for (const code of COUNTRY_CODES) {
      const cfg = COUNTRIES[code];
      expect(cfg.callingCode.startsWith('+')).toBe(true);
      expect(cfg.phoneDigitGroups.length).toBeGreaterThan(0);
    }
  });

  it('defaults to India', () => {
    expect(DEFAULT_COUNTRY).toBe('IN');
  });

  describe('resolveCountry', () => {
    it('resolves undefined (a doc that predates the field) to the default country', () => {
      expect(resolveCountry(undefined)).toBe(DEFAULT_COUNTRY);
    });

    it('passes through an explicit country unchanged', () => {
      const explicit: CountryCode = 'US';
      expect(resolveCountry(explicit)).toBe('US');
    });
  });
});
