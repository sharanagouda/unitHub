import { addDays, type CalendarDate } from './dates';
import type { Paise } from './money';
import type { Furnishing, PreferredTenants } from './export/vacancy';

/** How long a public listing stays up before the owner has to renew it. */
export const LISTING_DAYS = 30;
/** Hidden from everyone but its owner once this many people report it —
 *  one past the deepest warning colour (see reportLevel). */
export const REPORT_HIDE_AT = 4;
/** A listing carries a NEW badge for this many days, its first day included. */
export const NEW_LISTING_DAYS = 3;
/** Listings per page in "Find a home". */
export const LISTINGS_PAGE_SIZE = 10;

/**
 * A vacant house an owner chose to list in "Find a home". One per unit
 * (the doc id is the unit id). Public to every signed-in user, so it holds
 * only what the owner typed for strangers to see: the street address is
 * empty unless they chose to show it.
 */
export interface VacancyListing {
  id: string;
  ownerId: string;
  unitId: string;
  propertyId: string;
  title: string;
  locality: string;
  city: string;
  /** Lower-cased, trimmed city, for matching "Bengaluru" to "bengaluru ". */
  cityKey: string;
  /** '' unless the owner turned on "Show full address". */
  addressLine: string;
  /** A Google Maps link to the house — only if the owner chose to share
   *  its location. Absent or '' otherwise. */
  mapUrl?: string | undefined;
  floorLabel: string;
  rentPaise: Paise;
  depositPaise: Paise;
  availableFrom: CalendarDate;
  furnishing: Furnishing;
  preferred: PreferredTenants;
  note: string;
  contactName: string;
  contactPhone: string;
  listedOn: CalendarDate;
  expiresOn: CalendarDate;
  /** Users who reported it (each once). */
  reportedBy: string[];
}

/** Google Maps share links only (maps.app.goo.gl, goo.gl/maps,
 *  google.com/maps, maps.google.com and country domains): what "Share" in Google Maps gives, and
 *  nothing that could send a stranger somewhere else. firestore.rules
 *  checks the same pattern. */
export const MAP_LINK_PATTERN =
  /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.[a-z.]{2,6}\/maps|maps\.google\.[a-z.]{2,6})\/[^\s]*$/;

export function isMapLink(url: string): boolean {
  return url.length <= 300 && MAP_LINK_PATTERN.test(url.trim());
}

/** Where "Map" goes: the owner's pin, else a Maps search for the address
 *  they chose to show, else nothing. */
export function listingMapUrl(l: Pick<VacancyListing, 'mapUrl' | 'addressLine' | 'locality' | 'city'>): string | undefined {
  if (l.mapUrl) return l.mapUrl;
  if (!l.addressLine) return undefined;
  const q = [l.addressLine, l.locality, l.city].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export const cityKeyOf = (city: string): string => city.trim().toLowerCase().replace(/\s+/g, ' ');

export const expiryFrom = (today: CalendarDate): CalendarDate => addDays(today, LISTING_DAYS);

export const isLive = (l: VacancyListing, today: CalendarDate): boolean => l.expiresOn >= today;

/** Listed in the last NEW_LISTING_DAYS days (today counts as the first). */
export const isNewListing = (l: Pick<VacancyListing, 'listedOn'>, today: CalendarDate): boolean =>
  l.listedOn > addDays(today, -NEW_LISTING_DAYS) && l.listedOn <= today;

/** How strongly a card warns that others reported it: 0 none, then 1 light
 *  red, 2 red, 3 deep red. One more report than that hides it (REPORT_HIDE_AT). */
export type ReportLevel = 0 | 1 | 2 | 3;
export const reportLevel = (l: Pick<VacancyListing, 'reportedBy'>): ReportLevel =>
  Math.min(l.reportedBy.length, REPORT_HIDE_AT - 1) as ReportLevel;

/** One page of `items` (0-based page, clamped into range) and how many pages there are. */
export function pageOf<T>(items: readonly T[], page: number, size = LISTINGS_PAGE_SIZE): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(Math.max(0, page), pages - 1);
  return { items: items.slice(p * size, (p + 1) * size), page: p, pages };
}

/** What a viewer sees in "Find a home": live, not hidden by reports (an
 *  owner still sees their own), not one they reported themselves, in the
 *  chosen city, matching the search — newest first. */
export function visibleListings(
  listings: readonly VacancyListing[],
  opts: { today: CalendarDate; viewerId: string; cityKey?: string | undefined; search?: string | undefined },
): VacancyListing[] {
  const words = (opts.search ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return listings
    .filter(l => isLive(l, opts.today))
    .filter(l => l.ownerId === opts.viewerId || (l.reportedBy.length < REPORT_HIDE_AT && !l.reportedBy.includes(opts.viewerId)))
    .filter(l => !opts.cityKey || l.cityKey === opts.cityKey)
    .filter(l => {
      if (words.length === 0) return true;
      const text = [l.title, l.locality, l.city, l.addressLine, l.note].join(' ').toLowerCase();
      return words.every(w => text.includes(w));
    })
    .sort((a, b) => (a.listedOn < b.listedOn ? 1 : a.listedOn > b.listedOn ? -1 : a.id < b.id ? -1 : 1));
}

/** The cities with a live listing, for the filter chips: [key, label], by
 *  most listings then name. */
export function listingCities(listings: readonly VacancyListing[], today: CalendarDate): [string, string][] {
  const counts = new Map<string, { label: string; n: number }>();
  for (const l of listings) {
    if (!isLive(l, today)) continue;
    const c = counts.get(l.cityKey);
    counts.set(l.cityKey, { label: c?.label ?? l.city.trim(), n: (c?.n ?? 0) + 1 });
  }
  return [...counts.entries()]
    .sort((a, b) => b[1].n - a[1].n || a[1].label.localeCompare(b[1].label))
    .map(([k, v]) => [k, v.label]);
}

/** "2 BHK · Jayanagar 4th Block, Bengaluru". */
export function listingHeadline(l: Pick<VacancyListing, 'title' | 'locality' | 'city'>): string {
  const where = [l.locality.trim(), l.city.trim()].filter(Boolean).join(', ');
  return where ? `${l.title} · ${where}` : l.title;
}
