import { I18nManager, NativeModules } from 'react-native';
import { createMMKV } from 'react-native-mmkv';
import { CURRENCIES, type CurrencyCode } from '@domain/money';
import { CURRENCY_CHOSEN_KEY, CURRENCY_KEY, LANGUAGE_KEY, LANGUAGES, type LanguageCode } from './index';

/**
 * First-launch defaults from the phone's own settings (DECISIONS #26/#27):
 * a phone set to Hindi opens in Hindi. Only fills a setting the person
 * hasn't chosen yet — never overrides a choice. The currency is not taken
 * from the phone: the launch is for India, so it stays ₹ until the person
 * picks another (a phone set to "English (UK)" in India showed £).
 */

const EURO = [
  'AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK',
];
const REGION_CURRENCY: Record<string, CurrencyCode> = {
  IN: 'INR', US: 'USD', GB: 'GBP', AE: 'AED', SA: 'SAR', QA: 'QAR', SG: 'SGD', MY: 'MYR', AU: 'AUD', CA: 'CAD',
  NZ: 'NZD', NP: 'NPR', BD: 'BDT', PK: 'PKR', LK: 'LKR', ID: 'IDR', PH: 'PHP', TH: 'THB', JP: 'JPY', CN: 'CNY',
  KR: 'KRW', NG: 'NGN', KE: 'KES', ZA: 'ZAR', BR: 'BRL', MX: 'MXN',
  ...Object.fromEntries(EURO.map(r => [r, 'EUR' as CurrencyCode])),
};

/** "en-IN", "hi_IN", "zh-Hans-CN" → its parts; tolerant of "_" (Android) and "-" (BCP 47). */
function parts(tag: string): { language: string; script?: string; region?: string } {
  const [language = '', ...rest] = tag.split(/[-_]/);
  const script = rest.find(p => /^[A-Za-z]{4}$/.test(p));
  const region = rest.find(p => /^[A-Za-z]{2}$/.test(p))?.toUpperCase();
  return { language: language.toLowerCase(), ...(script ? { script } : {}), ...(region ? { region } : {}) };
}

/** The app language for a device locale, or undefined if we don't have it (falls back to English). */
export function languageForLocale(tag: string): LanguageCode | undefined {
  const { language, script, region } = parts(tag);
  // Our Chinese is Simplified; Traditional readers (Taiwan, Hong Kong) get English rather than the wrong script.
  if (language === 'zh' && (script === 'Hant' || region === 'TW' || region === 'HK' || region === 'MO')) return undefined;
  return LANGUAGES.find(l => l.code === language)?.code;
}

/** The currency for a device locale's region, or undefined if it isn't one we offer. Unused while the
 *  launch is India-first (₹ for everyone); kept for when the region should pick the currency again. */
export function currencyForLocale(tag: string): CurrencyCode | undefined {
  const { region } = parts(tag);
  const code = region ? REGION_CURRENCY[region] : undefined;
  return code && CURRENCIES.some(c => c.code === code) ? code : undefined;
}

/** The phone's locale tag, e.g. "en-IN". Hermes' Intl first, then the native constants. */
export function deviceLocale(): string | undefined {
  try {
    const tag = Intl.DateTimeFormat().resolvedOptions().locale;
    if (tag) return tag;
  } catch {
    // Intl missing — fall through to the native constants.
  }
  const android = (I18nManager.getConstants?.() as { localeIdentifier?: string } | undefined)?.localeIdentifier;
  if (android) return android;
  const ios = NativeModules.SettingsManager?.settings as { AppleLocale?: string; AppleLanguages?: string[] } | undefined;
  return ios?.AppleLocale ?? ios?.AppleLanguages?.[0];
}

/** Run once at startup, before the first render. */
export function applyDeviceDefaults(tag: string | undefined = deviceLocale()): void {
  if (!tag) return;
  const storage = createMMKV();
  if (storage.getString(LANGUAGE_KEY) === undefined) {
    const language = languageForLocale(tag);
    if (language) storage.set(LANGUAGE_KEY, language);
  }
  // Builds before 1.0.2 set the currency from the region. Drop one the
  // person never picked themselves, so it goes back to ₹.
  if (storage.getBoolean(CURRENCY_CHOSEN_KEY) !== true && storage.getString(CURRENCY_KEY) !== undefined) {
    storage.remove(CURRENCY_KEY);
  }
}
