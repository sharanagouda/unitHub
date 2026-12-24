import { createMMKV } from 'react-native-mmkv';
import { currencyForLanguage, CURRENCY_CHOSEN_KEY, CURRENCY_KEY, LANGUAGE_KEY } from '../index';
import { applyDeviceDefaults, currencyForLocale, languageForLocale } from '../deviceLocale';

describe('languageForLocale', () => {
  it('picks a language we have, from either tag style', () => {
    expect(languageForLocale('hi-IN')).toBe('hi');
    expect(languageForLocale('kn_IN')).toBe('kn');
    expect(languageForLocale('pt-BR')).toBe('pt');
    expect(languageForLocale('zh-Hans-CN')).toBe('zh');
  });

  it('falls back (undefined) for languages we lack and Traditional Chinese', () => {
    expect(languageForLocale('it-IT')).toBeUndefined();
    expect(languageForLocale('zh-Hant-TW')).toBeUndefined();
    expect(languageForLocale('zh-HK')).toBeUndefined();
  });
});

describe('currencyForLocale', () => {
  it('maps the region, including euro countries', () => {
    expect(currencyForLocale('en-IN')).toBe('INR');
    expect(currencyForLocale('en-US')).toBe('USD');
    expect(currencyForLocale('de-AT')).toBe('EUR');
    expect(currencyForLocale('ar-AE')).toBe('AED');
  });

  it('is undefined with no region or one we do not offer', () => {
    expect(currencyForLocale('en')).toBeUndefined();
    expect(currencyForLocale('en-CH')).toBeUndefined();
  });
});

describe('applyDeviceDefaults', () => {
  const storage = createMMKV();
  afterEach(() => [LANGUAGE_KEY, CURRENCY_KEY, CURRENCY_CHOSEN_KEY].forEach(k => storage.remove(k)));

  it("fills the language from the phone, and leaves the currency at ₹ whatever the region", () => {
    applyDeviceDefaults('en-GB');
    expect(storage.getString(LANGUAGE_KEY)).toBe('en');
    expect(storage.getString(CURRENCY_KEY)).toBeUndefined(); // unset reads as ₹
  });

  it('puts back ₹ where an older build took £ or $ from the region', () => {
    storage.set(CURRENCY_KEY, 'GBP');
    applyDeviceDefaults('en-GB');
    expect(storage.getString(CURRENCY_KEY)).toBeUndefined();
  });

  it('never overrides a choice the person made', () => {
    storage.set(LANGUAGE_KEY, 'en');
    storage.set(CURRENCY_KEY, 'USD');
    storage.set(CURRENCY_CHOSEN_KEY, true);
    applyDeviceDefaults('ja-JP');
    expect(storage.getString(LANGUAGE_KEY)).toBe('en');
    expect(storage.getString(CURRENCY_KEY)).toBe('USD');
  });
});

describe('layout direction', () => {
  it('marks Urdu and Arabic right to left, others not', () => {
    const { isRtlLanguage } = jest.requireActual<typeof import('../index')>('../index');
    expect(isRtlLanguage('ur')).toBe(true);
    expect(isRtlLanguage('ar')).toBe(true);
    expect(isRtlLanguage('hi')).toBe(false);
    expect(languageForLocale('ar-AE')).toBe('ar');
    expect(languageForLocale('ur-PK')).toBe('ur');
  });
});

describe('currencyForLanguage (an Indian language brings ₹ unless the person chose a currency)', () => {
  it('switches to ₹ for an Indian language', () => {
    expect(currencyForLanguage('hi', 'USD', false)).toBe('INR');
    expect(currencyForLanguage('kn', undefined, false)).toBe('INR');
  });

  it("never overrides a currency the person picked, and leaves other languages alone", () => {
    expect(currencyForLanguage('hi', 'USD', true)).toBeUndefined();
    expect(currencyForLanguage('es', 'USD', false)).toBeUndefined();
    expect(currencyForLanguage('ur', 'PKR', false)).toBeUndefined();
    expect(currencyForLanguage('hi', 'INR', false)).toBeUndefined();
  });

  it("keeps Bengali's taka and Tamil's rupee/dollar where those languages are also at home", () => {
    expect(currencyForLanguage('bn', 'BDT', false)).toBeUndefined();
    expect(currencyForLanguage('ta', 'LKR', false)).toBeUndefined();
    expect(currencyForLanguage('ta', 'SGD', false)).toBeUndefined();
    expect(currencyForLanguage('bn', 'USD', false)).toBe('INR');
  });
});
