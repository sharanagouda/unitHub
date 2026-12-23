/**
 * Money is stored and computed as integer paise. Never a float.
 * ₹18,000 === 1_800_000 paise.
 *
 * Rationale: a rent ledger that accumulates float error produces balances
 * that are off by fractions of a rupee and never reconcile. Integers cannot.
 */

declare const PaiseBrand: unique symbol;
export type Paise = number & { readonly [PaiseBrand]: true };

export const ZERO = 0 as Paise;

/** Construct from a whole number of paise. */
export function paise(n: number): Paise {
  if (!Number.isInteger(n)) {
    throw new Error(`Paise must be an integer, got ${n}`);
  }
  return n as Paise;
}

/** Construct from rupees. Accepts up to 2 decimal places. */
export function rupees(n: number): Paise {
  return paise(Math.round(n * 100));
}

export const add = (a: Paise, b: Paise): Paise => (a + b) as Paise;
export const sub = (a: Paise, b: Paise): Paise => (a - b) as Paise;
export const min = (a: Paise, b: Paise): Paise => (a < b ? a : b);
export const max = (a: Paise, b: Paise): Paise => (a > b ? a : b);
export const sum = (xs: readonly Paise[]): Paise =>
  xs.reduce<Paise>((acc, x) => add(acc, x), ZERO);
export const isZero = (a: Paise): boolean => a === 0;
export const isPositive = (a: Paise): boolean => a > 0;

/** Clamp negatives to zero — used for "pending" which is never negative. */
export const floorZero = (a: Paise): Paise => (a < 0 ? ZERO : a);

/**
 * Currencies the app can show amounts in (DECISIONS #27). Amounts are
 * always stored in hundredths (the `Paise` type), whatever the currency —
 * a currency with no minor unit in everyday use (yen, rupiah, won) just
 * hides the fraction. Three-decimal currencies (KWD, BHD, OMR) are left
 * out on purpose: hundredths can't represent them.
 *
 * Symbols that are right-to-left (the dirham, riyal) are shown as the ISO
 * code instead, which reads unambiguously in any script.
 */
export interface Currency {
  code: string;
  symbol: string;
  /** 'lakh' groups as 1,08,000 (India, Nepal, Bangladesh); 'thousands' as 108,000. */
  grouping: 'lakh' | 'thousands';
  decimals: 0 | 2;
}

export const CURRENCIES = [
  { code: 'INR', symbol: '₹', grouping: 'lakh', decimals: 2 },
  { code: 'USD', symbol: '$', grouping: 'thousands', decimals: 2 },
  { code: 'EUR', symbol: '€', grouping: 'thousands', decimals: 2 },
  { code: 'GBP', symbol: '£', grouping: 'thousands', decimals: 2 },
  { code: 'AED', symbol: 'AED ', grouping: 'thousands', decimals: 2 },
  { code: 'SAR', symbol: 'SAR ', grouping: 'thousands', decimals: 2 },
  { code: 'QAR', symbol: 'QAR ', grouping: 'thousands', decimals: 2 },
  { code: 'SGD', symbol: 'S$', grouping: 'thousands', decimals: 2 },
  { code: 'MYR', symbol: 'RM', grouping: 'thousands', decimals: 2 },
  { code: 'AUD', symbol: 'A$', grouping: 'thousands', decimals: 2 },
  { code: 'CAD', symbol: 'C$', grouping: 'thousands', decimals: 2 },
  { code: 'NZD', symbol: 'NZ$', grouping: 'thousands', decimals: 2 },
  { code: 'NPR', symbol: 'Rs ', grouping: 'lakh', decimals: 2 },
  { code: 'BDT', symbol: '৳', grouping: 'lakh', decimals: 2 },
  { code: 'PKR', symbol: 'Rs ', grouping: 'thousands', decimals: 2 },
  { code: 'LKR', symbol: 'Rs ', grouping: 'thousands', decimals: 2 },
  { code: 'IDR', symbol: 'Rp ', grouping: 'thousands', decimals: 0 },
  { code: 'PHP', symbol: '₱', grouping: 'thousands', decimals: 2 },
  { code: 'THB', symbol: '฿', grouping: 'thousands', decimals: 2 },
  { code: 'JPY', symbol: '¥', grouping: 'thousands', decimals: 0 },
  { code: 'CNY', symbol: 'CN¥', grouping: 'thousands', decimals: 2 },
  { code: 'KRW', symbol: '₩', grouping: 'thousands', decimals: 0 },
  { code: 'NGN', symbol: '₦', grouping: 'thousands', decimals: 2 },
  { code: 'KES', symbol: 'KSh ', grouping: 'thousands', decimals: 2 },
  { code: 'ZAR', symbol: 'R ', grouping: 'thousands', decimals: 2 },
  { code: 'BRL', symbol: 'R$', grouping: 'thousands', decimals: 2 },
  { code: 'MXN', symbol: 'MX$', grouping: 'thousands', decimals: 2 },
] as const satisfies readonly Currency[];

export type CurrencyCode = (typeof CURRENCIES)[number]['code'];
export const DEFAULT_CURRENCY: CurrencyCode = 'INR';

let display: Currency = CURRENCIES[0];

/**
 * The currency every amount is shown in. One per device, chosen in More
 * (default ₹) — not per property, because the dashboard, rent list and
 * exports add amounts up across properties, and a sum of mixed currencies
 * means nothing. Set by @i18n's useT/useCurrency before anything renders.
 */
export function setDisplayCurrency(code: string | undefined): void {
  display = CURRENCIES.find(c => c.code === code) ?? CURRENCIES[0];
}

export function displayCurrency(): Currency {
  return display;
}

/** "₹", "$", "AED" — the symbol on its own, e.g. for "Amount (₹)" labels. */
export function currencyLabel(): string {
  return display.symbol.trim();
}

/**
 * "₹1,08,000", "$108,000", "AED 108,000.50". Hand-rolled rather than via
 * Intl because Hermes' Intl support for en-IN grouping is inconsistent
 * across Android versions.
 */
export function formatMoney(p: Paise, opts: { paise?: boolean } = {}): string {
  const c = display;
  const negative = p < 0;
  const abs = Math.abs(p);
  const whole = c.decimals === 0 ? Math.round(abs / 100) : Math.floor(abs / 100);
  const frac = c.decimals === 0 ? 0 : abs % 100;

  const s = String(whole);
  let grouped: string;
  if (c.grouping === 'thousands') {
    grouped = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  } else if (s.length <= 3) {
    grouped = s;
  } else {
    const last3 = s.slice(-3);
    const rest = s.slice(0, -3);
    grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
  }

  const showPaise = c.decimals === 2 && (opts.paise ?? frac !== 0);
  const tail = showPaise ? '.' + String(frac).padStart(2, '0') : '';
  return `${negative ? '-' : ''}${c.symbol}${grouped}${tail}`;
}
