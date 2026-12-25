import { addMonths, daysBetween, type CalendarDate } from '../dates';

export interface AgreementDue {
  tenancyId: string;
  tenantName: string;
  endDate: CalendarDate;
  /** Days until it ends; negative once it has ended. */
  daysLeft: number;
}

/** How far ahead to start reminding — most Indian rental agreements run
 *  11 months, and a month is enough to renew or give notice. */
export const AGREEMENT_REMIND_DAYS = 30;

/**
 * Current tenancies whose agreement ends within `withinDays` (or already
 * has, without being renewed — i.e. the end date wasn't moved on), soonest
 * first.
 */
export function agreementsEndingSoon(
  tenancies: ReadonlyArray<{
    id: string;
    tenantName: string;
    status: string;
    agreementEndDate?: CalendarDate | null | undefined;
  }>,
  today: CalendarDate,
  withinDays = AGREEMENT_REMIND_DAYS,
): AgreementDue[] {
  return tenancies
    .filter((t): t is typeof t & { agreementEndDate: CalendarDate } => t.status === 'active' && !!t.agreementEndDate)
    .map(t => ({ tenancyId: t.id, tenantName: t.tenantName, endDate: t.agreementEndDate, daysLeft: daysBetween(today, t.agreementEndDate) }))
    .filter(a => a.daysLeft <= withinDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

/** "ends in 12 days" / "ends today" / "ended 3 days ago". */
export function agreementDueLabel(daysLeft: number): string {
  if (daysLeft === 0) return 'ends today';
  if (daysLeft > 0) return `ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
  const ago = -daysLeft;
  return `ended ${ago} day${ago === 1 ? '' : 's'} ago`;
}

/** Rent is usually raised once a year (often 5–10%): suggest a review this
 *  long after the last change, a month before the year is up. */
export const RENT_REVIEW_AFTER_MONTHS = 11;

export interface RentReviewDue {
  tenancyId: string;
  tenantName: string;
  /** When the current rent started. */
  since: CalendarDate;
}

/**
 * Current tenancies whose rent hasn't changed in RENT_REVIEW_AFTER_MONTHS,
 * longest-unchanged first (DECISIONS #30). Skips ones already listed as
 * agreements to renew (renewing is when rent is agreed anyway) and ones the
 * owner snoozed until after `today`.
 */
export function rentReviewsDue(
  tenancies: ReadonlyArray<{
    id: string;
    tenantName: string;
    status: string;
    rentRevisions: ReadonlyArray<{ effectiveFrom: CalendarDate }>;
    agreementEndDate?: CalendarDate | null | undefined;
  }>,
  today: CalendarDate,
  snoozedUntil: Readonly<Record<string, string>> = {},
): RentReviewDue[] {
  const renewing = new Set(agreementsEndingSoon(tenancies, today).map(a => a.tenancyId));
  return tenancies
    .filter(t => t.status === 'active' && !renewing.has(t.id) && !((snoozedUntil[t.id] ?? '') > today))
    .flatMap(t => {
      const since = t.rentRevisions.reduce<CalendarDate | undefined>(
        (latest, r) => (!latest || r.effectiveFrom > latest ? r.effectiveFrom : latest),
        undefined,
      );
      return since && addMonths(since, RENT_REVIEW_AFTER_MONTHS) <= today ? [{ tenancyId: t.id, tenantName: t.tenantName, since }] : [];
    })
    .sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0));
}
