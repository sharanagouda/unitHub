import { chargesSummary } from '../rent/splitBill';
import type { CalendarDate } from '../dates';
import { periodKeyLabel } from '../dates';
import { displayCurrency, formatMoney, type Paise } from '../money';
import type { Payment, PeriodLedgerRow } from '../types';
import { allocationsForPeriod } from './statement';

export interface ReceiptMeta {
  tenantName: string;
  /** Door/unit number, printed first in the address ("749, Sainagar road…"). */
  unitLabel?: string;
  /** Printed above "(Landlord)"; a blank signature line when unset. */
  ownerName?: string;
  /** Landlord's PAN, printed after "(Landlord)". When unset, a blank
   *  "PAN: ______" line is printed so the owner can write it in by hand. */
  ownerPan?: string;
  /** "addressLine, city" — undefined until the property fetch resolves. */
  propertyAddress?: string;
  /** Per tenancy: 1 for the tenancy's first month, 2 for the next, … */
  receiptNo: number;
  /** The day the receipt is generated — used for "Date" when no payment
   *  date is available, and to decide whether it's still provisional. */
  generatedOn: CalendarDate;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** "Dec 01 2021" — the receipt's own date style. */
export function formatReceiptDate(d: CalendarDate): string {
  const [y, m, day] = d.split('-');
  return `${MONTHS_SHORT[Number(m) - 1] ?? ''} ${day} ${y}`;
}

/** "Rs.7000", or "Rs.7000.50" when there are paise — no digit grouping, as on
 *  the paper format owners already use. */
export function formatReceiptAmount(p: Paise): string {
  const c = displayCurrency();
  // Outside India: "USD 7,000" — the ISO code, as on a formal receipt.
  if (c.code !== 'INR') return `${c.code} ${formatMoney(p).replace(c.symbol, '')}`;
  const whole = Math.floor(p / 100);
  const fraction = p % 100;
  return `Rs.${whole}${fraction ? `.${String(fraction).padStart(2, '0')}` : ''}`;
}

/**
 * The rent receipt for one period, as HTML for react-native-html-to-pdf
 * (inline CSS only). Layout follows the standard Indian house-rent receipt
 * owners already hand out (docs/DECISIONS.md #19):
 *
 *   Provisional (only when unpaid in part, or dated before the period ends)
 *   RENT RECEIPT  December 2021                 Receipt No: 1
 *   Generated on UnitHub                        Date: Dec 29 2021
 *   Received sum of INR Rs.7000 from … towards the rent of property located
 *   at … for the period from Dec 01 2021 to Dec 31 2021
 *   P Saraswathamma (Landlord)   PAN: ABCDE1234F (or a blank line to fill in)
 */
export function formatRentReceiptHtml(row: PeriodLedgerRow, payments: readonly Payment[], meta: ReceiptMeta): string {
  const allocations = allocationsForPeriod(
    row,
    payments.filter(p => !p.voided),
  );
  // The day the money came in — the latest payment towards this period.
  const receiptDate = allocations.reduce<CalendarDate | undefined>(
    (latest, { payment }) => (!latest || payment.paidOn > latest ? payment.paidOn : latest),
    undefined,
  ) ?? meta.generatedOn;
  const provisional = row.pendingPaise > 0 || receiptDate < row.period.to;
  // Extra charges on the month, e.g. a share of a split bill (@domain/rent/splitBill).
  const charges = chargesSummary(row.period);

  const address = [meta.unitLabel, meta.propertyAddress].filter((s): s is string => !!s).join(', ');
  const landlord = meta.ownerName ? escapeHtml(meta.ownerName) : '<span class="blank"></span>';

  return `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #172B2A; padding: 32px; }
  .receipt { border: 1px solid #172B2A; padding: 28px 32px; }
  .provisional { text-align: center; font-size: 18px; letter-spacing: 1px; color: #5E726F; margin-bottom: 20px; }
  .row { display: flex; justify-content: space-between; align-items: baseline; }
  .title { font-size: 18px; font-weight: 700; }
  .title .month { font-weight: 400; margin-left: 12px; }
  .sub { margin-top: 6px; font-size: 13px; color: #5E726F; }
  .body { margin-top: 32px; font-size: 15px; line-height: 1.6; }
  .sign { margin-top: 48px; font-size: 15px; }
  .pan { margin-left: 32px; }
  .pan-blank { width: 140px; }
  .blank { display: inline-block; width: 180px; border-bottom: 1px solid #172B2A; }
</style>
</head>
<body>
  <div class="receipt">
    ${provisional ? '<div class="provisional">Provisional</div>' : ''}
    <div class="row">
      <div class="title">RENT RECEIPT<span class="month">${escapeHtml(periodKeyLabel(row.period.key))}</span></div>
      <div>Receipt No: ${meta.receiptNo}</div>
    </div>
    <div class="row sub">
      <div>Generated on UnitHub</div>
      <div>Date: <strong>${formatReceiptDate(receiptDate)}</strong></div>
    </div>
    <div class="body">
      Received sum of ${displayCurrency().code === 'INR' ? 'INR ' : ''}${formatReceiptAmount(row.paidPaise)} from <strong>${escapeHtml(meta.tenantName)}</strong>
      towards the rent of property${address ? ` located at <strong>${escapeHtml(address)}</strong>` : ''}
      for the period from <strong>${formatReceiptDate(row.period.from)}</strong> to <strong>${formatReceiptDate(row.period.to)}</strong>${charges ? `<br/>(${escapeHtml(charges)})` : ''}
    </div>
    <div class="sign">${landlord} &nbsp; (Landlord)${displayCurrency().code === 'INR' ? `<span class="pan">PAN: ${meta.ownerPan?.trim() ? escapeHtml(meta.ownerPan.trim()) : '<span class="blank pan-blank"></span>'}</span>` : ''}</div>
  </div>
</body>
</html>`;
}
