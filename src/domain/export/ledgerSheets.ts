import { formatCalendarDate, periodKeyLabel, type CalendarDate } from '../dates';
import type { Ledger, Payment, RentPeriodStatus } from '../types';
import type { ReportSheet } from './rentReport';
import { METHOD_LABEL } from './statement';

const rs = (p: number): number => Math.round(p) / 100;

const STATUS_LABEL: Record<RentPeriodStatus, string> = { paid: 'Paid', partial: 'Part paid', pending: 'Pending' };

/**
 * One tenant's rent history as an Excel workbook: a month-by-month History
 * sheet (rent, extra charges, paid, pending, totals) and a Payments sheet.
 * Amounts stay numbers so Excel can sum them. Replaces the old CSV export.
 */
export function buildLedgerSheets(
  ledger: Ledger,
  payments: readonly Payment[],
  meta: { tenantName: string; generatedOn: CalendarDate },
): ReportSheet[] {
  const head = [`Rent history for ${meta.tenantName}`, `Generated on ${formatCalendarDate(meta.generatedOn)}`];

  const monthRows = ledger.rows.map(row => {
    const items = row.period.lineItems;
    return [
      periodKeyLabel(row.period.key),
      formatCalendarDate(row.period.from),
      formatCalendarDate(row.period.to),
      formatCalendarDate(row.period.dueDate),
      rs(row.period.rentPaise),
      rs(row.period.expectedPaise - row.period.rentPaise),
      rs(row.period.expectedPaise),
      rs(row.paidPaise),
      rs(row.pendingPaise),
      STATUS_LABEL[row.status],
      items.map(i => `${i.label} ${rs(i.amountPaise)}`).join(', '),
    ];
  });
  const extraRows: (string | number)[][] = [
    ['Total', '', '', '', '', '', rs(ledger.totalExpectedPaise), rs(ledger.totalPaidPaise), rs(ledger.totalPendingPaise), '', ''],
  ];
  if (ledger.creditPaise > 0) extraRows.push(['Credit (paid ahead)', '', '', '', '', '', '', rs(ledger.creditPaise), '', '', '']);
  const history: ReportSheet = {
    name: 'History',
    rows: [
      [head[0]],
      [head[1]],
      [],
      ['Month', 'From', 'To', 'Due date', 'Rent (Rs)', 'Charges (Rs)', 'Expected (Rs)', 'Paid (Rs)', 'Pending (Rs)', 'Status', 'Charge details'],
      ...monthRows,
      ...extraRows,
    ],
    columnWidths: [16, 13, 13, 13, 12, 13, 14, 12, 13, 11, 30],
    boldRows: [0, 3, ...extraRows.map((_, i) => 4 + monthRows.length + i)],
    freezeRows: 4,
  };

  const monthById = new Map(ledger.rows.map(r => [r.period.id as string, periodKeyLabel(r.period.key)]));
  const paid = payments
    .slice()
    .sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : 0))
    .map(p => [
      formatCalendarDate(p.paidOn),
      rs(p.amountPaise),
      METHOD_LABEL[p.method],
      p.allocations.map(a => monthById.get(a.rentPeriodId)).filter(Boolean).join(', ') || 'Advance / unallocated',
      p.voided ? 'Voided' : '',
      p.note ?? '',
    ]);
  const paymentsSheet: ReportSheet = {
    name: 'Payments',
    rows: [['Date', 'Amount (Rs)', 'Method', 'For month(s)', 'Voided', 'Note'], ...paid],
    columnWidths: [13, 13, 12, 28, 9, 30],
    boldRows: [0],
    freezeRows: 1,
  };

  return [history, paymentsSheet];
}
