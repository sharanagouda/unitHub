import { LANGUAGES, translate, type StringKey } from '../index';
import en from '../en.json';

const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');

describe('language files', () => {
  it.each(LANGUAGES.filter(l => l.code !== 'en'))('$name has only English keys, with the same placeholders', lang => {
    for (const [key, text] of Object.entries(lang.strings)) {
      expect(en).toHaveProperty([key]);
      expect([key, placeholders(text!)]).toEqual([key, placeholders(en[key as StringKey])]);
      expect(text!.trim()).not.toBe('');
    }
  });

  it.each(LANGUAGES.filter(l => l.code !== 'en'))('$name translates every key', lang => {
    expect(Object.keys(en).filter(k => !(k in lang.strings))).toEqual([]);
  });
});

describe('translate', () => {
  it('fills placeholders', () => {
    expect(translate('en', 'tenantHome.movedIn', { date: '1 Dec 2026' })).toBe('Moved in 1 Dec 2026');
    expect(translate('kn', 'tenantHome.perMonth', { amount: '₹15,000' })).toBe('₹15,000/ತಿಂಗಳು');
  });

  it('returns the chosen language', () => {
    expect(translate('hi', 'tabs.home')).toBe('होम');
    expect(translate('ta', 'tabs.rent')).toBe('வாடகை');
    expect(translate('te', 'tabs.more')).toBe('మరిన్ని');
  });
});
