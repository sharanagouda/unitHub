import type { CalendarDate, PeriodKey } from '../dates';
import { periodKeyLabel } from '../dates';
import { displayCurrency, sum, type Paise } from '../money';
import type { Payment, PeriodLedgerRow } from '../types';
import { formatReceiptAmount, formatReceiptDate } from './invoice';
import { allocationsForPeriod } from './statement';

/**
 * India's financial year runs 1 April – 31 March; "FY 2025-26" starts in
 * April 2025. Tenants claiming HRA give their employer a year's rent, with
 * the landlord's PAN once it passes ₹1 lakh (DECISIONS #30).
 */
export function financialYearOf(key: PeriodKey | CalendarDate): number {
  const [y, m] = key.split('-').map(Number);
  return (m ?? 1) >= 4 ? (y ?? 0) : (y ?? 0) - 1;
}

/** "FY 2025-26". */
export function financialYearLabel(startYear: number): string {
  return `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

/** Financial years with any rent paid, newest first. */
export function financialYearsWithRent(rows: readonly PeriodLedgerRow[]): number[] {
  const years = new Set(rows.filter(r => r.paidPaise > 0).map(r => financialYearOf(r.period.key)));
  return [...years].sort((a, b) => b - a);
}

/** The months of one financial year that had rent due, oldest first. */
export function rowsInFinancialYear(rows: readonly PeriodLedgerRow[], startYear: number): PeriodLedgerRow[] {
  return rows
    .filter(r => financialYearOf(r.period.key) === startYear)
    .sort((a, b) => (a.period.key < b.period.key ? -1 : a.period.key > b.period.key ? 1 : 0));
}

export interface YearlyStatementMeta {
  tenantName: string;
  unitLabel?: string;
  propertyAddress?: string;
  ownerName?: string;
  ownerPan?: string;
  generatedOn: CalendarDate;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Dates each month's rent was paid on, "Apr 05 2025, Apr 20 2025". */
function paidOnText(row: PeriodLedgerRow, payments: readonly Payment[]): string {
  const dates = new Set<string>();
  for (const { payment } of allocationsForPeriod(row, payments)) dates.add(payment.paidOn);
  for (const c of row.fromCredit ?? []) dates.add(c.paidOn);
  return [...dates]
    .sort()
    .map(d => formatReceiptDate(d as CalendarDate))
    .join(', ');
}

/**
 * One page with every month of a financial year: rent, amount paid and when,
 * the total, and the landlord's name and PAN — what an employer asks for to
 * allow HRA. HTML for react-native-html-to-pdf, styled like the monthly
 * receipt (@domain/export/invoice).
 */
export function formatYearlyStatementHtml(
  allRows: readonly PeriodLedgerRow[],
  payments: readonly Payment[],
  startYear: number,
  meta: YearlyStatementMeta,
): string {
  const live = payments.filter(p => !p.voided);
  const rows = rowsInFinancialYear(allRows, startYear);
  const totalPaid = sum(rows.map(r => r.paidPaise)) as Paise;
  const totalPending = sum(rows.map(r => r.pendingPaise)) as Paise;
  const address = [meta.unitLabel, meta.propertyAddress].filter((s): s is string => !!s).join(', ');
  const landlord = meta.ownerName?.trim() ? escapeHtml(meta.ownerName.trim()) : '<span class="blank"></span>';
  const inr = displayCurrency().code === 'INR';
  const pan = meta.ownerPan?.trim() ? escapeHtml(meta.ownerPan.trim()) : '<span class="blank pan-blank"></span>';

  const body = rows
    .map(
      r => `<tr>
        <td>${escapeHtml(periodKeyLabel(r.period.key))}</td>
        <td class="num">${formatReceiptAmount(r.period.expectedPaise)}</td>
        <td class="num">${formatReceiptAmount(r.paidPaise)}</td>
        <td>${paidOnText(r, live)}</td>
      </tr>`,
    )
    .join('');

  return `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #172B2A; padding: 32px; }
  .box { border: 1px solid #172B2A; padding: 28px 32px; }
  .row { display: flex; justify-content: space-between; align-items: baseline; }
  .title { font-size: 18px; font-weight: 700; }
  .sub { margin-top: 6px; font-size: 13px; color: #5E726F; }
  .body { margin-top: 24px; font-size: 15px; line-height: 1.6; }
  table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 14px; }
  th, td { border-bottom: 1px solid #C9D3D1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { font-weight: 700; }
  .num { text-align: right; white-space: nowrap; }
  tfoot td { font-weight: 700; border-bottom: none; }
  .sign { margin-top: 48px; font-size: 15px; }
  .pan { margin-left: 32px; }
  .pan-blank { width: 140px; }
  .blank { display: inline-block; width: 180px; border-bottom: 1px solid #172B2A; }
</style>
</head>
<body>
  <div class="box">
    <div class="row">
      <div class="title">RENT STATEMENT &nbsp; ${financialYearLabel(startYear)}</div>
      <div>Date: <strong>${formatReceiptDate(meta.generatedOn)}</strong></div>
    </div>
    <div class="sub">1 April ${startYear} to 31 March ${startYear + 1} · Generated on UnitHub</div>
    <div class="body">
      Rent received from <strong>${escapeHtml(meta.tenantName)}</strong>
      for the property${address ? ` located at <strong>${escapeHtml(address)}</strong>` : ''}:
    </div>
    <table>
      <thead><tr><th>Month</th><th class="num">Rent</th><th class="num">Paid</th><th>Paid on</th></tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr><td>Total</td><td></td><td class="num">${formatReceiptAmount(totalPaid)}</td><td>${
        totalPending > 0 ? `Pending: ${formatReceiptAmount(totalPending)}` : ''
      }</td></tr></tfoot>
    </table>
    <div class="body">
      I confirm that I have received a total of ${inr ? 'INR ' : ''}${formatReceiptAmount(totalPaid)} as rent for the above period.
    </div>
    <div class="sign">${landlord} &nbsp; (Landlord)${inr ? `<span class="pan">PAN: ${pan}</span>` : ''}</div>
  </div>
</body>
</html>`;
}
