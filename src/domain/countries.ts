/**
 * A small, explicit set of supported countries — not arbitrary ISO 4217.
 * This app's near-term scope is "a handful of specific countries", not
 * every currency on Earth; extend this list deliberately, not generically.
 *
 * Deliberately has no timezone field — India/UAE/Singapore are fixed-offset
 * (no DST) so a country-keyed offset works for them, but the US/UK observe
 * DST and would be silently wrong for roughly half the year under the same
 * scheme. Timezone gets its own, smaller preset list — see dates.ts's
 * `TIMEZONE_PRESETS`.
 */
// The runtime source of truth for the set of supported codes — zod schemas
// (e.g. PropertyDoc's `country` field) import this tuple directly rather
// than re-listing the codes, so the two can never drift apart.
export const COUNTRY_CODES = ['IN', 'US', 'GB', 'AE', 'SG'] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];

export interface CountryConfig {
  code: CountryCode;
  name: string;
  currencyCode: string;
  currencySymbol: string;
  /** Which hand-rolled digit-grouping algorithm formatMoney uses for this
   *  country — see money.ts's own comment for why this is hand-rolled
   *  rather than Intl (inconsistent Hermes/Android ICU support). */
  grouping: 'lakh-crore' | 'thousands';
  callingCode: string;
  /** How a local phone number (digits only, no calling code) splits into
   *  groups for display, e.g. [5, 5] for India's "98765 43210". The sum is
   *  also this country's required local-number length. */
  phoneDigitGroups: readonly number[];
}

export const COUNTRIES: Record<CountryCode, CountryConfig> = {
  IN: {
    code: 'IN',
    name: 'India',
    currencyCode: 'INR',
    currencySymbol: '₹',
    grouping: 'lakh-crore',
    callingCode: '+91',
    phoneDigitGroups: [5, 5],
  },
  US: {
    code: 'US',
    name: 'United States',
    currencyCode: 'USD',
    currencySymbol: '$',
    grouping: 'thousands',
    callingCode: '+1',
    phoneDigitGroups: [3, 3, 4],
  },
  GB: {
    code: 'GB',
    name: 'United Kingdom',
    currencyCode: 'GBP',
    currencySymbol: '£',
    grouping: 'thousands',
    callingCode: '+44',
    phoneDigitGroups: [4, 6],
  },
  AE: {
    code: 'AE',
    name: 'United Arab Emirates',
    currencyCode: 'AED',
    // The dirham glyph (د.إ) is RTL and unsupported by this app's hand-
    // rolled (non-Intl) formatting — the ISO code reads unambiguously
    // either way.
    currencySymbol: 'AED',
    grouping: 'thousands',
    callingCode: '+971',
    phoneDigitGroups: [2, 3, 4],
  },
  SG: {
    code: 'SG',
    name: 'Singapore',
    currencyCode: 'SGD',
    // Prefixed to disambiguate from USD's bare '$'.
    currencySymbol: 'S$',
    grouping: 'thousands',
    callingCode: '+65',
    phoneDigitGroups: [4, 4],
  },
};

export const DEFAULT_COUNTRY: CountryCode = 'IN';

/** A doc's `country` field is optional — undefined means the doc predates
 *  the field, same backward-compat convention as every other optional
 *  field added to an existing Firestore doc. This is the one place that
 *  default is resolved; callers pass the field's raw value, not a whole
 *  doc, so this stays independent of the data layer (domain/ imports
 *  nothing from data/). */
export function resolveCountry(country: CountryCode | undefined): CountryCode {
  return country ?? DEFAULT_COUNTRY;
}
