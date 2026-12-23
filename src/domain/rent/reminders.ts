import { addDays, daysBetween, formatCalendarDate, periodKeyLabel, type CalendarDate, type PeriodKey } from '../dates';
import { formatMoney, sum, type Paise } from '../money';
import type { TenancyId } from '../ids';
import type { Payment, RentPeriod, Tenancy } from '../types';
import { collectiblePeriods, type RentCollection } from './collection';
import { computeLedger } from './ledger';
import { generateRentPeriods } from './periods';

/**
 * A tenancy's stored periods plus any month not written yet. Periods are
 * only written when the owner opens a tenancy's Ledger (ensureRentPeriods),
 * so a screen that summarizes every tenancy can't rely on them being there.
 * Ids are deterministic, so a stored period always wins over its generated
 * twin (it may carry line items the generator doesn't know about).
 */
export function withGeneratedPeriods(tenancy: Tenancy, stored: readonly RentPeriod[], today: CalendarDate): RentPeriod[] {
  const byId = new Map<string, RentPeriod>();
  for (const p of stored) if (p.tenancyId === tenancy.id) byId.set(p.id, p);
  const asOf = tenancy.status === 'ended' && tenancy.moveOutDate ? tenancy.moveOutDate : today;
  for (const g of generateRentPeriods(tenancy, asOf)) if (!byId.has(g.id)) byId.set(g.id, g);
  return [...byId.values()];
}

export interface RentDue {
  tenancyId: TenancyId;
  pendingPaise: Paise;
  /** How many months are unpaid or partly paid. */
  months: number;
  oldestKey: PeriodKey;
  oldestDueDate: CalendarDate;
  /** Days past the oldest due date; negative when it's still coming up. */
  daysLate: number;
}

/**
 * Active tenancies with rent overdue or due within `withinDays`, most
 * overdue first. Due dates follow the owner's rent-collection setting.
 */
export function rentDueSoon(
  tenancies: readonly Tenancy[],
  periods: readonly RentPeriod[],
  payments: readonly Payment[],
  today: CalendarDate,
  mode: RentCollection,
  withinDays = 7,
): RentDue[] {
  const horizon = addDays(today, withinDays);
  const out: RentDue[] = [];
  for (const t of tenancies) {
    if (t.status !== 'active') continue;
    const own = collectiblePeriods(withGeneratedPeriods(t, periods, today), today, mode, false);
    const rows = computeLedger(
      own,
      payments.filter(p => p.tenancyId === t.id),
    ).rows.filter(r => r.pendingPaise > 0 && r.period.dueDate <= horizon);
    const oldest = rows[0];
    if (!oldest) continue;
    out.push({
      tenancyId: t.id,
      pendingPaise: sum(rows.map(r => r.pendingPaise)),
      months: rows.length,
      oldestKey: oldest.period.key,
      oldestDueDate: oldest.period.dueDate,
      daysLate: daysBetween(oldest.period.dueDate, today),
    });
  }
  return out.sort((a, b) => b.daysLate - a.daysLate);
}

/** "Overdue 12 days", "Due today", "Due in 3 days". */
export function dueLabel(daysLate: number): string {
  if (daysLate > 0) return `Overdue ${daysLate} day${daysLate === 1 ? '' : 's'}`;
  if (daysLate === 0) return 'Due today';
  return `Due in ${-daysLate} day${daysLate === -1 ? '' : 's'}`;
}

/** The friendly reminder an owner sends a tenant over WhatsApp or SMS. */
export function rentReminderText(input: { tenantName: string; due: RentDue; ownerName?: string }): string {
  const { due } = input;
  const what =
    due.months === 1
      ? `rent of ${formatMoney(due.pendingPaise)} for ${periodKeyLabel(due.oldestKey)}`
      : `rent of ${formatMoney(due.pendingPaise)} for ${due.months} months (from ${periodKeyLabel(due.oldestKey)})`;
  const when =
    due.daysLate > 0
      ? `was due on ${formatCalendarDate(due.oldestDueDate)}`
      : due.daysLate === 0
        ? 'is due today'
        : `is due on ${formatCalendarDate(due.oldestDueDate)}`;
  const name = input.tenantName.trim().split(/\s+/)[0] ?? input.tenantName;
  const signOff = input.ownerName?.trim() ? `\n- ${input.ownerName.trim()}` : '';
  return `Hi ${name}, a friendly reminder that your ${what} ${when}. Thank you!${signOff}`;
}
