/**
 * Owner → tenant notices (docs/DECISIONS.md #28). Pure decisions only; the
 * Firestore writes live in @data/saveNotice.
 */

export const NOTICE_MAX_LENGTH = 300;
/** How long a notice stays on the tenant's Home. */
export const NOTICE_SHOW_DAYS = 30;
/** At most this many on the tenant's Home, newest first. */
export const NOTICE_SHOW_MAX = 5;

interface TenancyLike {
  unitId: string;
  status: 'active' | 'ended';
  tenantUserId: string | null;
}
interface UnitLike {
  id: string;
  propertyId: string;
}

/**
 * Who a notice for `propertyId` goes to: the linked tenants of the
 * property's active tenancies, once each. A tenant who hasn't linked the
 * app has no account to send to.
 */
export function noticeRecipients(
  propertyId: string,
  tenancies: readonly TenancyLike[],
  units: readonly UnitLike[],
): string[] {
  const unitIds = new Set(units.filter(u => u.propertyId === propertyId).map(u => u.id));
  const ids = new Set<string>();
  for (const tn of tenancies) {
    if (tn.status === 'active' && tn.tenantUserId && unitIds.has(tn.unitId)) ids.add(tn.tenantUserId);
  }
  return [...ids];
}

/** Newest first. `createdAt` is null only for a moment after posting. */
export function sortNoticesNewestFirst<T extends { createdAt: Date | null }>(notices: readonly T[]): T[] {
  const time = (n: T) => n.createdAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  return [...notices].sort((a, b) => time(b) - time(a));
}

/** What the tenant's Home shows: the last NOTICE_SHOW_DAYS, newest first, at most NOTICE_SHOW_MAX. */
export function noticesToShow<T extends { createdAt: Date | null }>(notices: readonly T[], now: Date): T[] {
  const cutoff = now.getTime() - NOTICE_SHOW_DAYS * 24 * 60 * 60 * 1000;
  return sortNoticesNewestFirst(notices.filter(n => !n.createdAt || n.createdAt.getTime() >= cutoff)).slice(0, NOTICE_SHOW_MAX);
}
