import { daysBetween, type CalendarDate } from '../dates';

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
