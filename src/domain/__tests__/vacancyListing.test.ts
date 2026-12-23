import { calendarDate as d } from '../dates';
import { paise } from '../money';
import {
  cityKeyOf,
  expiryFrom,
  isMapLink,
  isNewListing,
  listingCities,
  listingHeadline,
  listingMapUrl,
  pageOf,
  reportLevel,
  visibleListings,
  type VacancyListing,
} from '../vacancyListing';

function listing(over: Partial<VacancyListing> = {}): VacancyListing {
  return {
    id: 'u1', ownerId: 'o1', unitId: 'u1', propertyId: 'p1', title: '2 BHK', locality: 'Jayanagar', city: 'Bengaluru',
    cityKey: 'bengaluru', addressLine: '', floorLabel: '', rentPaise: paise(1_800_000), depositPaise: paise(0),
    availableFrom: d('2026-12-23'), furnishing: 'semi', preferred: 'any', note: 'Near metro', contactName: 'Asha',
    contactPhone: '+91 98765 43210', listedOn: d('2026-12-20'), expiresOn: d('2027-01-19'), reportedBy: [],
    ...over,
  };
}
const TODAY = d('2026-12-23');

describe('vacancy listings', () => {
  it('lists for 30 days and matches cities however they were typed', () => {
    expect(expiryFrom(TODAY)).toBe('2027-01-22');
    expect(cityKeyOf('  New   Delhi ')).toBe('new delhi');
  });

  it('shows live listings newest first, filtered by city and every search word', () => {
    const all = [
      listing({ id: 'a', listedOn: d('2026-12-01') }),
      listing({ id: 'b', listedOn: d('2026-12-22'), locality: 'Indiranagar' }),
      listing({ id: 'c', city: 'Mysuru', cityKey: 'mysuru' }),
      listing({ id: 'old', expiresOn: d('2026-12-22') }),
    ];
    const ids = (o: Parameters<typeof visibleListings>[1]) => visibleListings(all, o).map(l => l.id);
    expect(ids({ today: TODAY, viewerId: 'v' })).toEqual(['b', 'c', 'a']);
    expect(ids({ today: TODAY, viewerId: 'v', cityKey: 'mysuru' })).toEqual(['c']);
    expect(ids({ today: TODAY, viewerId: 'v', search: 'indira 2 bhk' })).toEqual(['b']);
    expect(ids({ today: TODAY, viewerId: 'v', search: 'metro' })).toEqual(['b', 'c', 'a']);
  });

  it('hides a listing from whoever reported it, and from everyone at 4 reports — except its owner', () => {
    const once = listing({ id: 'once', reportedBy: ['v'] });
    const many = listing({ id: 'many', reportedBy: ['x', 'y', 'z', 'w2'] });
    expect(visibleListings([once, many], { today: TODAY, viewerId: 'v' })).toEqual([]);
    expect(visibleListings([once, many], { today: TODAY, viewerId: 'w' }).map(l => l.id)).toEqual(['once']);
    expect(visibleListings([many], { today: TODAY, viewerId: 'o1' }).map(l => l.id)).toEqual(['many']);
  });

  it('city chips by number of live listings', () => {
    const all = [listing({ id: 'a' }), listing({ id: 'b', city: 'bengaluru ' }), listing({ id: 'c', city: 'Mysuru', cityKey: 'mysuru' })];
    expect(listingCities(all, TODAY)).toEqual([['bengaluru', 'Bengaluru'], ['mysuru', 'Mysuru']]);
  });

  it('accepts only Google Maps share links', () => {
    expect(isMapLink('https://maps.app.goo.gl/AbC123xyz')).toBe(true);
    expect(isMapLink('https://www.google.com/maps/place/12.97,77.59')).toBe(true);
    expect(isMapLink('https://maps.google.co.in/?q=12.97,77.59')).toBe(true);
    expect(isMapLink('https://evil.com/maps.app.goo.gl/x')).toBe(false);
    expect(isMapLink('http://maps.app.goo.gl/x')).toBe(false);
    expect(isMapLink('maps.app.goo.gl/x')).toBe(false);
  });

  it('Map opens the pin, else a search for the shown address, else nothing', () => {
    expect(listingMapUrl(listing({ mapUrl: 'https://maps.app.goo.gl/x', addressLine: '12 MG Road' }))).toBe('https://maps.app.goo.gl/x');
    expect(listingMapUrl(listing({ addressLine: '12 MG Road' }))).toBe(
      'https://www.google.com/maps/search/?api=1&query=12%20MG%20Road%2C%20Jayanagar%2C%20Bengaluru',
    );
    expect(listingMapUrl(listing())).toBeUndefined();
  });

  it('headline', () => {
    expect(listingHeadline(listing())).toBe('2 BHK · Jayanagar, Bengaluru');
    expect(listingHeadline(listing({ locality: '', city: '' }))).toBe('2 BHK');
  });

  it('report warning deepens with each report, up to deep red', () => {
    expect([0, 1, 2, 3].map(n => reportLevel(listing({ reportedBy: Array.from({ length: n }, (_, i) => `r${i}`) })))).toEqual([0, 1, 2, 3]);
  });

  it('NEW for the first 3 days of a listing', () => {
    expect(isNewListing(listing({ listedOn: TODAY }), TODAY)).toBe(true);
    expect(isNewListing(listing({ listedOn: d('2026-12-21') }), TODAY)).toBe(true);
    expect(isNewListing(listing({ listedOn: d('2026-12-20') }), TODAY)).toBe(false);
  });

  it('pages, clamping a page past the end', () => {
    const items = Array.from({ length: 23 }, (_, i) => i);
    expect(pageOf(items, 0)).toEqual({ items: items.slice(0, 10), page: 0, pages: 3 });
    expect(pageOf(items, 9)).toEqual({ items: [20, 21, 22], page: 2, pages: 3 });
    expect(pageOf([], 0)).toEqual({ items: [], page: 0, pages: 1 });
  });
});
