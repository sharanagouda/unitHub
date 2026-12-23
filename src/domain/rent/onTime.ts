import { formatCalendarDate, type CalendarDate, type PeriodKey } from '../dates';
import { formatMoney, type Paise } from '../money';
import type { Payment, PeriodLedgerRow } from '../types';
import type { MyRentMonth, MyRentPayment } from './myRent';

/**
 * One month's rent as the on-time record sees it: when it was due, how much,
 * and the payments made towards it. Built from a tenancy's ledger rows
 * (`dueMonthsFromLedger`) or from a "Rent I pay" rental (`dueMonthsFromMyRent`).
 */
export interface DueMonth {
  key: PeriodKey;
  dueDate: CalendarDate;
  expectedPaise: Paise;
  payments: readonly { paidOn: CalendarDate; amountPaise: Paise }[];
}

export interface OnTimeRecord {
  /** Months paid in full by their due date, counted back from the latest. */
  streak: number;
  /** Months paid in full by their due date, out of `counted`. */
  onTime: number;
  /** Months that are settled or past due. Not counted: a month still open
   *  whose due date hasn't passed, and a month with nothing to pay. */
  counted: number;
}

/** The day a month's payments first added up to what was due, if they have. */
function paidInFullOn(month: DueMonth): CalendarDate | undefined {
  let total = 0;
  for (const p of [...month.payments].sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : 0))) {
    total += p.amountPaise;
    if (total >= month.expectedPaise) return p.paidOn;
  }
  return undefined;
}

/**
 * How reliably rent has been paid on time. A month is on time when it was
 * paid in full on or before its due date. A month paid early counts at once;
 * an unpaid month counts (as late) only once its due date has passed.
 */
export function onTimeRecord(months: readonly DueMonth[], today: CalendarDate): OnTimeRecord {
  const judged = [...months]
    .filter(m => m.expectedPaise > 0)
    .sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0))
    .flatMap(m => {
      const fullOn = paidInFullOn(m);
      if (!fullOn && m.dueDate >= today) return []; // still open, not yet due
      return [fullOn !== undefined && fullOn <= m.dueDate];
    });

  const firstLate = judged.indexOf(false);
  return {
    streak: firstLate === -1 ? judged.length : firstLate,
    onTime: judged.filter(Boolean).length,
    counted: judged.length,
  };
}

/**
 * A tenancy's months from its ledger rows. Pass the rows of a ledger built
 * from `collectiblePeriods`, so due dates already follow the owner's
 * rent-collection setting. Each payment counts with the amount it allocated
 * to that period; voided payments don't count.
 */
export function dueMonthsFromLedger(rows: readonly PeriodLedgerRow[], payments: readonly Payment[]): DueMonth[] {
  return rows.map(row => ({
    key: row.period.key,
    dueDate: row.period.dueDate,
    expectedPaise: row.period.expectedPaise,
    payments: payments
      .filter(p => !p.voided)
      .flatMap(p =>
        p.allocations
          .filter(a => a.rentPeriodId === row.period.id)
          .map(a => ({ paidOn: p.paidOn, amountPaise: a.amountPaise })),
      )
      // Paid ahead counts from the day it was paid.
      .concat(row.fromCredit ?? []),
  }));
}

/** A "Rent I pay" rental's months, from `myRentMonths`. */
export function dueMonthsFromMyRent(months: readonly MyRentMonth[], payments: readonly MyRentPayment[]): DueMonth[] {
  return months.map(m => ({
    key: m.key,
    dueDate: m.dueDate,
    expectedPaise: m.rentPaise,
    payments: payments.filter(p => p.monthKey === m.key).map(p => ({ paidOn: p.paidOn, amountPaise: p.amountPaise })),
  }));
}

/** "11 of 12 months on time · 5 in a row", or undefined before any month counts. */
export function onTimeSummary(record: OnTimeRecord): string | undefined {
  if (record.counted === 0) return undefined;
  const months = record.counted === 1 ? 'month' : 'months';
  const base = `${record.onTime} of ${record.counted} ${months} paid on time`;
  return record.streak >= 2 ? `${base} · ${record.streak} in a row` : base;
}

/**
 * The text a tenant shares as a rent reference with a future landlord. The
 * payments behind it were recorded by the landlord, not the tenant, which is
 * what makes it worth sharing, so the text says so.
 */
export function formatRentRecordText(input: {
  tenantName: string;
  ownerName?: string;
  moveInDate: CalendarDate;
  moveOutDate?: CalendarDate | null;
  rentPaise: Paise;
  record: OnTimeRecord;
  generatedOn: CalendarDate;
}): string {
  const { record } = input;
  const period = input.moveOutDate
    ? `${formatCalendarDate(input.moveInDate)} to ${formatCalendarDate(input.moveOutDate)}`
    : `since ${formatCalendarDate(input.moveInDate)}`;
  const lines = [
    `Rent record: ${input.tenantName}`,
    '',
    `Tenant ${period}${input.ownerName ? `, landlord ${input.ownerName}` : ''}`,
    `Monthly rent: ${formatMoney(input.rentPaise)}`,
    `Paid on time: ${record.onTime} of ${record.counted} month${record.counted === 1 ? '' : 's'}`,
  ];
  if (record.streak >= 2) lines.push(`Current streak: ${record.streak} months in a row`);
  lines.push('', `Payments recorded by the landlord in UnitHub. Generated ${formatCalendarDate(input.generatedOn)}.`);
  return lines.join('\n');
}
