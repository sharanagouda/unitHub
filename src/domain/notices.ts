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
  tenantName?: string;
}
interface UnitLike {
  id: string;
  propertyId: string;
  label?: string;
}

export interface NoticeRecipient {
  tenantUserId: string;
  /** "Ravi Kumar · 101", or "Ravi Kumar · 101, 102" for someone renting two units. */
  title: string;
}

/**
 * Who can get a notice for `propertyId`: the linked tenants of the
 * property's active tenancies, once each, in unit order. A tenant who
 * hasn't linked the app has no account to send to.
 */
export function noticeRecipientOptions(
  propertyId: string,
  tenancies: readonly TenancyLike[],
  units: readonly UnitLike[],
): NoticeRecipient[] {
  const own = units
    .filter(u => u.propertyId === propertyId)
    .sort((a, b) => (a.label ?? '').localeCompare(b.label ?? '', undefined, { numeric: true }));
  const byTenant = new Map<string, { name: string; units: string[] }>();
  for (const unit of own) {
    for (const tn of tenancies) {
      if (tn.unitId !== unit.id || tn.status !== 'active' || !tn.tenantUserId) continue;
      const entry = byTenant.get(tn.tenantUserId) ?? { name: tn.tenantName ?? '', units: [] };
      if (unit.label) entry.units.push(unit.label);
      byTenant.set(tn.tenantUserId, entry);
    }
  }
  return [...byTenant].map(([tenantUserId, { name, units: labels }]) => ({
    tenantUserId,
    title: [name, labels.join(', ')].filter(Boolean).join(' · '),
  }));
}

/** Tenants of the property's active tenancies who haven't linked the app, so can't get a notice ("Neha · 201"). */
export function noticeUnlinkedTenants(
  propertyId: string,
  tenancies: readonly TenancyLike[],
  units: readonly UnitLike[],
): string[] {
  const own = units
    .filter(u => u.propertyId === propertyId)
    .sort((a, b) => (a.label ?? '').localeCompare(b.label ?? '', undefined, { numeric: true }));
  return own.flatMap(unit =>
    tenancies
      .filter(tn => tn.unitId === unit.id && tn.status === 'active' && !tn.tenantUserId)
      .map(tn => [tn.tenantName ?? '', unit.label ?? ''].filter(Boolean).join(' · ')),
  );
}

/** The uids from noticeRecipientOptions. */
export function noticeRecipients(
  propertyId: string,
  tenancies: readonly TenancyLike[],
  units: readonly UnitLike[],
): string[] {
  return noticeRecipientOptions(propertyId, tenancies, units).map(r => r.tenantUserId);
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
