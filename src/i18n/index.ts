import { useCallback } from 'react';
import { I18nManager } from 'react-native';
import { createMMKV, useMMKVBoolean, useMMKVString } from 'react-native-mmkv';
import { formatCalendarDate, periodKeyLabel, type CalendarDate, type PeriodKey } from '@domain/dates';
import {
  currencyLabel,
  DEFAULT_CURRENCY,
  displayCurrency,
  formatMoney,
  setDisplayCurrency,
  type CurrencyCode,
  type Paise,
} from '@domain/money';
import en from './en.json';
import arabic from './arabic.json';
import bengali from './bengali.json';
import chinese from './chinese.json';
import french from './french.json';
import german from './german.json';
import gujarati from './gujarati.json';
import hindi from './hindi.json';
import indonesian from './indonesian.json';
import japanese from './japanese.json';
import kannada from './kannada.json';
import malayalam from './malayalam.json';
import marathi from './marathi.json';
import odia from './odia.json';
import portuguese from './portuguese.json';
import punjabi from './punjabi.json';
import russian from './russian.json';
import spanish from './spanish.json';
import tamil from './tamil.json';
import telugu from './telugu.json';
import urdu from './urdu.json';

/**
 * App text, one JSON file per language (DECISIONS #26). en.json is the
 * source of truth: every key lives there, and any key another language
 * hasn't translated falls back to English rather than showing a blank.
 * `{name}` placeholders are filled from `vars`.
 */
export type StringKey = keyof typeof en;
type Strings = Partial<Record<StringKey, string>>;

export const LANGUAGES = [
  { code: 'en', name: 'English', strings: en as Strings },
  { code: 'hi', name: 'हिन्दी', strings: hindi as Strings },
  { code: 'kn', name: 'ಕನ್ನಡ', strings: kannada as Strings },
  { code: 'te', name: 'తెలుగు', strings: telugu as Strings },
  { code: 'ta', name: 'தமிழ்', strings: tamil as Strings },
  { code: 'ml', name: 'മലയാളം', strings: malayalam as Strings },
  { code: 'mr', name: 'मराठी', strings: marathi as Strings },
  { code: 'bn', name: 'বাংলা', strings: bengali as Strings },
  { code: 'gu', name: 'ગુજરાતી', strings: gujarati as Strings },
  { code: 'pa', name: 'ਪੰਜਾਬੀ', strings: punjabi as Strings },
  { code: 'or', name: 'ଓଡ଼ିଆ', strings: odia as Strings },
  { code: 'ur', name: 'اردو', strings: urdu as Strings },
  { code: 'es', name: 'Español', strings: spanish as Strings },
  { code: 'fr', name: 'Français', strings: french as Strings },
  { code: 'pt', name: 'Português', strings: portuguese as Strings },
  { code: 'de', name: 'Deutsch', strings: german as Strings },
  { code: 'ru', name: 'Русский', strings: russian as Strings },
  { code: 'id', name: 'Bahasa Indonesia', strings: indonesian as Strings },
  { code: 'zh', name: '简体中文', strings: chinese as Strings },
  { code: 'ja', name: '日本語', strings: japanese as Strings },
  { code: 'ar', name: 'العربية', strings: arabic as Strings },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]['code'];
export type Translate = (key: StringKey, vars?: Record<string, string | number>) => string;

/** Languages written right to left; the whole layout mirrors for these. */
const RTL_LANGUAGES: readonly string[] = ['ur', 'ar'];

export function isRtlLanguage(code: string): boolean {
  return RTL_LANGUAGES.includes(code);
}

/**
 * Point React Native's layout direction at `code`. The flip only applies
 * after the app restarts, so this returns true when one is needed.
 */
export function syncLayoutDirection(code: string): boolean {
  const rtl = isRtlLanguage(code);
  if (I18nManager.isRTL === rtl) return false;
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  return true;
}

/** MMKV key for the chosen language — per device, like the theme. */
export const LANGUAGE_KEY = 'unithub.language';

function isLanguage(code: string | undefined): code is LanguageCode {
  return LANGUAGES.some(l => l.code === code);
}

export function translate(code: LanguageCode, key: StringKey, vars?: Record<string, string | number>): string {
  const strings = LANGUAGES.find(l => l.code === code)?.strings ?? en;
  const text = strings[key] ?? en[key];
  // `{cur}` is always the chosen currency's symbol ("Amount ({cur})").
  const all: Record<string, string | number> = { cur: currencyLabel(), ...vars };
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in all ? String(all[name]) : m));
}

let languageStore: ReturnType<typeof createMMKV> | undefined;

/** `t()` in the language chosen right now, for code outside React — the
 *  helpers in @lib that raise alerts or throw errors a screen shows. A
 *  screen uses useT instead, so it re-renders when the language changes. */
export const currentT: Translate = (key, vars) => {
  languageStore ??= createMMKV();
  const code = languageStore.getString(LANGUAGE_KEY);
  return translate(isLanguage(code) ? code : 'en', key, vars);
};

/** MMKV key for the chosen currency — per device, like the language. */
export const CURRENCY_KEY = 'unithub.currency';

/** Set once the person picks a currency themselves; from then on a language change never touches it. */
export const CURRENCY_CHOSEN_KEY = 'unithub.currencyChosen';

const INDIAN_LANGUAGES: readonly string[] = ['hi', 'kn', 'te', 'ta', 'ml', 'mr', 'bn', 'gu', 'pa', 'or'];
/** Indian languages also spoken where another currency is used: Bengali in Bangladesh, Tamil in Sri Lanka and SE Asia. */
const KEEP_CURRENCY: Readonly<Record<string, readonly string[]>> = { bn: ['BDT'], ta: ['LKR', 'SGD', 'MYR'] };

/**
 * The currency to switch to when the language changes, or undefined to
 * leave it: an Indian language means ₹, unless the person picked a
 * currency themselves or it's already that language's other home currency.
 */
export function currencyForLanguage(
  language: string,
  current: string | undefined,
  chosenByUser: boolean,
): CurrencyCode | undefined {
  if (chosenByUser || !INDIAN_LANGUAGES.includes(language) || current === 'INR') return undefined;
  if (current && KEEP_CURRENCY[language]?.includes(current)) return undefined;
  return 'INR';
}

/** The chosen currency code and a setter (the person's own pick); unset means ₹. */
export function useCurrency(): [CurrencyCode, (code: CurrencyCode) => void] {
  const [stored, setStored] = useMMKVString(CURRENCY_KEY);
  const [, setChosen] = useMMKVBoolean(CURRENCY_CHOSEN_KEY);
  // Applied during render so formatMoney is right for this render and its
  // children — every translated screen calls useT, which calls this.
  setDisplayCurrency(stored);
  const set = useCallback(
    (code: CurrencyCode) => {
      setDisplayCurrency(code);
      setStored(code);
      setChosen(true);
    },
    [setStored, setChosen],
  );
  return [(displayCurrency().code as CurrencyCode) ?? DEFAULT_CURRENCY, set];
}

/** The chosen language and a setter; unset means English. */
export function useLanguage(): [LanguageCode, (code: LanguageCode) => void] {
  const [stored, setStored] = useMMKVString(LANGUAGE_KEY);
  return [isLanguage(stored) ? stored : 'en', setStored];
}

/** For the language pickers: sets the language, and ₹ along with an Indian one (see currencyForLanguage). */
export function useChooseLanguage(): (code: LanguageCode) => void {
  const [, setLanguage] = useLanguage();
  const [currency, setCurrency] = useMMKVString(CURRENCY_KEY);
  const [chosen] = useMMKVBoolean(CURRENCY_CHOSEN_KEY);
  return useCallback(
    (code: LanguageCode) => {
      setLanguage(code);
      const next = currencyForLanguage(code, currency, chosen === true);
      if (next) {
        setDisplayCurrency(next);
        setCurrency(next);
      }
    },
    [setLanguage, currency, setCurrency, chosen],
  );
}

/** `t('tabs.home')` in the chosen language; re-renders when it changes. */
export function useT(): Translate {
  const [code] = useLanguage();
  // Subscribing here re-renders every translated screen when the currency
  // changes, so amounts formatted on the same render pick it up too.
  const [currency] = useCurrency();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- currency changes what translate() fills in
  return useCallback<Translate>((key, vars) => translate(code, key, vars), [code, currency]);
}

/** "Overdue 3 days" / "Due today" / "Due in 2 days" — @domain/rent/reminders' dueLabel, translated. */
export function dueText(t: Translate, daysLate: number): string {
  if (daysLate > 0) return daysLate === 1 ? t('due.overdueOne') : t('due.overdueMany', { n: daysLate });
  if (daysLate === 0) return t('due.today');
  return daysLate === -1 ? t('due.inOne') : t('due.inMany', { n: -daysLate });
}

/** "ends in 5 days" / "ended 2 days ago" — @domain/rent/agreements' agreementDueLabel, translated. */
export function agreementText(t: Translate, daysLeft: number): string {
  if (daysLeft === 0) return t('agreement.endsToday');
  if (daysLeft > 0) return daysLeft === 1 ? t('agreement.endsInOne') : t('agreement.endsInMany', { n: daysLeft });
  return daysLeft === -1 ? t('agreement.endedOne') : t('agreement.endedMany', { n: -daysLeft });
}

/** Greeting key for the local hour — same boundaries as @ui/greeting. */
export function greetingKey(hour: number): StringKey {
  if (hour < 12) return 'greeting.morning';
  if (hour < 17) return 'greeting.afternoon';
  return 'greeting.evening';
}

/** English, for code paths with no hook (and their tests). */
export const englishT: Translate = (key, vars) => translate('en', key, vars);

/** "3 of 6 months paid on time · 2 in a row" — @domain/rent/onTime's onTimeSummary, translated. */
export function onTimeText(t: Translate, record: { onTime: number; counted: number; streak: number }): string | undefined {
  if (record.counted === 0) return undefined;
  const base =
    record.counted === 1 ? t('onTime.one', { onTime: record.onTime }) : t('onTime.many', { onTime: record.onTime, n: record.counted });
  return record.streak >= 2 ? t('onTime.streak', { text: base, n: record.streak }) : base;
}

/** "₹18,000 → ₹19,800 (+10.0%) from 1 Jan 2027" — @domain/rent/periods' rentChangeLabel, translated. */
export function rentChangeText(
  t: Translate,
  revision: { effectiveFrom: CalendarDate; rentPaise: Paise },
  previous: { rentPaise: Paise } | undefined,
): string {
  const date = formatCalendarDate(revision.effectiveFrom);
  if (!previous) return t('rentChange.first', { amount: formatMoney(revision.rentPaise), date });
  const pct = ((revision.rentPaise - previous.rentPaise) / previous.rentPaise) * 100;
  const sign = pct >= 0 ? '+' : '';
  return t('rentChange.change', {
    from: formatMoney(previous.rentPaise),
    to: formatMoney(revision.rentPaise),
    pct: `${sign}${pct.toFixed(1)}%`,
    date,
  });
}

/** "₹500/month · from Jan 2027" — @domain/rent/charges' chargeTerms, translated. */
export function chargeText(t: Translate, c: { amountPaise: Paise; fromKey: PeriodKey; toKey?: PeriodKey | undefined }): string {
  const short = (k: PeriodKey) => {
    const label = periodKeyLabel(k);
    return `${label.slice(0, 3)} ${label.slice(-4)}`;
  };
  const amount = formatMoney(c.amountPaise);
  if (c.toKey === c.fromKey) return t('charge.only', { amount, month: periodKeyLabel(c.fromKey) });
  if (c.toKey === undefined) return t('charge.from', { amount, month: short(c.fromKey) });
  return t('charge.range', { amount, from: short(c.fromKey), to: short(c.toKey) });
}
