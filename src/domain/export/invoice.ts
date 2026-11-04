import { formatCalendarDate, periodKeyLabel } from '../dates';
import { formatINR } from '../money';
import type { Payment, PeriodLedgerRow } from '../types';
import { allocationsForPeriod, METHOD_LABEL } from './statement';

export interface InvoiceMeta {
  tenantName: string;
  unitLabel?: string;
  /** Falls back to "Property owner" when unset — UserDoc.name is optional. */
  ownerName?: string;
  /** "addressLine, city" — undefined until LedgerScreen's own additive
   *  property fetch resolves. */
  propertyAddress?: string;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * An informal, unnumbered rent invoice as an HTML string, meant for
 * react-native-html-to-pdf's WebView-based conversion (inline CSS only —
 * the most reliable form for that). Same "informal summary, not a numbered
 * receipt" framing formatPeriodStatement already uses verbatim — see
 * docs/DECISIONS.md #13's still-open receipt-numbering question, which this
 * deliberately does not answer. No receipt number, landlord PAN or revenue
 * stamp — the first isn't decided, the other two need data this app
 * doesn't collect.
 */
export function formatPeriodInvoiceHtml(
  row: PeriodLedgerRow,
  periodPayments: readonly Payment[],
  meta: InvoiceMeta,
): string {
  const allocations = allocationsForPeriod(row, periodPayments);
  const ownerName = meta.ownerName ?? 'Property owner';

  const paymentRows = allocations.length
    ? allocations
        .map(
          ({ payment, amountPaise }) => `
        <tr>
          <td>${formatCalendarDate(payment.paidOn)}</td>
          <td>${METHOD_LABEL[payment.method]}</td>
          <td class="amount">${formatINR(amountPaise)}</td>
        </tr>`,
        )
        .join('')
    : `<tr><td colspan="3" class="muted">No payments recorded for this period yet.</td></tr>`;

  return `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #172B2A; padding: 24px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .muted { color: #5E726F; }
  .meta { margin: 16px 0 24px; }
  .meta div { margin-bottom: 2px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { text-align: left; padding: 6px 4px; border-bottom: 1px solid #E2EAE7; font-size: 13px; }
  .amount { text-align: right; }
  .totals { margin-top: 16px; width: 100%; }
  .totals td { border: none; padding: 4px; }
  .totals .label { color: #5E726F; }
  .totals .value { text-align: right; font-weight: 600; }
  .disclaimer { margin-top: 32px; font-size: 11px; color: #5E726F; }
</style>
</head>
<body>
  <h1>Rent receipt — ${escapeHtml(periodKeyLabel(row.period.key))}</h1>
  <div class="muted">${escapeHtml(ownerName)}</div>

  <div class="meta">
    <div><strong>${escapeHtml(meta.tenantName)}</strong>${meta.unitLabel ? ` · Unit ${escapeHtml(meta.unitLabel)}` : ''}</div>
    ${meta.propertyAddress ? `<div class="muted">${escapeHtml(meta.propertyAddress)}</div>` : ''}
    <div>Period: ${formatCalendarDate(row.period.from)} – ${formatCalendarDate(row.period.to)}</div>
    <div>Due: ${formatCalendarDate(row.period.dueDate)}</div>
  </div>

  <table>
    <thead>
      <tr><th>Date</th><th>Method</th><th class="amount">Amount</th></tr>
    </thead>
    <tbody>${paymentRows}</tbody>
  </table>

  <table class="totals">
    <tr><td class="label">Expected</td><td class="value">${formatINR(row.period.expectedPaise)}</td></tr>
    <tr><td class="label">Paid</td><td class="value">${formatINR(row.paidPaise)}</td></tr>
    ${row.pendingPaise > 0 ? `<tr><td class="label">Pending</td><td class="value">${formatINR(row.pendingPaise)}</td></tr>` : ''}
  </table>

  <div class="disclaimer">This is an informal summary, not a numbered receipt.</div>
</body>
</html>`;
}
