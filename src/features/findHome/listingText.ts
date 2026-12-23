import { formatCalendarDate, type CalendarDate } from '@domain/dates';
import type { ReportLevel, VacancyListing } from '@domain/vacancyListing';
import type { Translate } from '@i18n';
import type { Theme } from '@ui/theme';

/** wa.me wants the number with its country code and digits only; a bare
 *  10-digit Indian number gets +91. */
export function whatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

export function availableText(t: Translate, l: Pick<VacancyListing, 'availableFrom'>, today: CalendarDate): string {
  return l.availableFrom > today
    ? t('findHome.availableFrom', { date: formatCalendarDate(l.availableFrom) })
    : t('findHome.availableNow');
}

export function reportedText(t: Translate, n: number): string {
  return n === 1 ? t('findHome.reportedOne') : t('findHome.reportedMany', { n });
}

/** Alpha (hex) of the danger colour washed over a reported card: light red,
 *  red, deep red. */
const TINT_ALPHA: Record<Exclude<ReportLevel, 0>, string> = { 1: '1F', 2: '40', 3: '70' };

/** Background and border of a reported listing's card; undefined when nobody
 *  reported it. Built on the theme's danger colour, so it suits dark mode too. */
export function reportTint(theme: Theme, level: ReportLevel): { bg: string; border: string } | undefined {
  if (level === 0) return undefined;
  return { bg: `${theme.colors.danger}${TINT_ALPHA[level]}`, border: theme.colors.danger };
}
