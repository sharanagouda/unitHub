import { formatCalendarDate, periodKeyLabel, type CalendarDate } from '../dates';
import type { Paise } from '../money';
import { computeLedger } from '../rent/ledger';
import { generateRentPeriods, rentOn } from '../rent/periods';
import type { Payment, RentPeriod, Tenancy } from '../types';
import { METHOD_LABEL } from './statement';

/** One worksheet: plain cells, numbers stay numbers so Excel can sum them. */
export interface ReportSheet {
  name: string;
  rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>;
  columnWidths?: readonly number[];
  /** Row indices (0-based) to bold — headers and totals. */
  boldRows?: readonly number[];
  /** Keep the top N rows visible while scrolling. */
  freezeRows?: number;
}

export interface RentReportInput {
  from: CalendarDate;
  to: CalendarDate;
  /** "Today" — the report date, and how far an active tenancy's months run. */
  today: CalendarDate;
  tenancies: readonly Tenancy[];
  units: ReadonlyArray<{ id: string; label: string; propertyId: string }>;
  properties: ReadonlyArray<{ id: string; name: string }>;
  periods: readonly RentPeriod[];
  payments: readonly Payment[];
}

const STATUS_LABEL = { paid: 'Paid', partial: 'Partial', pending: 'Pending' } as const;

/** Paise → rupees as a plain number (Excel formats it). */
const rs = (p: Paise | number): number => Math.round(p) / 100;

/**
 * Stored periods plus any not yet written: periods are materialized lazily
 * (ensureRentPeriods runs when a Ledger is opened), so a tenancy whose
 * ledger nobody has opened lately would otherwise be missing months. Ids are
 * deterministic, so a generated period merges cleanly with a stored one.
 */
export function completePeriods(tenancies: readonly Tenancy[], stored: readonly RentPeriod[], today: CalendarDate): RentPeriod[] {
  const byId = new Map(stored.map(p => [p.id as string, p]));
  for (const t of tenancies) {
    const asOf = t.status === 'ended' && t.moveOutDate ? t.moveOutDate : today;
    for (const p of generateRentPeriods(t, asOf)) {
      if (!byId.has(p.id)) byId.set(p.id, p);
    }
  }
  return [...byId.values()];
}

/**
 * The owner's rent report for a date range, as worksheets:
 * - Summary — totals for the range.
 * - Rent by month — every tenant's month that overlaps the range, with
 *   expected / paid towards it / pending.
 * - Payments — money received between the dates (voided payments excluded).
 * - Tenants — everyone who lived in a unit during the range.
 */
export function buildRentReport(input: RentReportInput): ReportSheet[] {
  const { from, to, today } = input;
  const unitById = new Map(input.units.map(u => [u.id, u]));
  const propertyName = new Map(input.properties.map(p => [p.id, p.name]));
  const tenancyById = new Map(input.tenancies.map(t => [t.id as string, t]));

  const where = (t: Tenancy | undefined): [string, string] => {
    const unit = t ? unitById.get(t.unitId) : undefined;
    return [unit ? (propertyName.get(unit.propertyId) ?? '') : '', unit?.label ?? ''];
  };

  const ownTenancyIds = new Set(input.tenancies.map(t => t.id as string));
  const periods = completePeriods(input.tenancies, input.periods, today).filter(p => ownTenancyIds.has(p.tenancyId));
  const ledgerRows = computeLedger(periods, input.payments).rows;

  // --- Rent by month ---
  const inRange = ledgerRows
    .filter(r => r.period.from <= to && r.period.to >= from)
    .sort((a, b) => {
      const ta = tenancyById.get(a.period.tenancyId)?.tenantName ?? '';
      const tb = tenancyById.get(b.period.tenancyId)?.tenantName ?? '';
      return ta.localeCompare(tb) || (a.period.from < b.period.from ? -1 : 1);
    });

  let expected = 0;
  let paidTowards = 0;
  let pending = 0;
  const monthRows = inRange.map(r => {
    const t = tenancyById.get(r.period.tenancyId);
    const [property, unit] = where(t);
    const charges = r.period.lineItems.reduce((n, li) => n + li.amountPaise, 0);
    expected += r.period.expectedPaise;
    paidTowards += r.paidPaise;
    pending += r.pendingPaise;
    return [
      t?.tenantName ?? '',
      t?.tenantPhone ?? '',
      property,
      unit,
      periodKeyLabel(r.period.key),
      formatCalendarDate(r.period.from),
      formatCalendarDate(r.period.to),
      formatCalendarDate(r.period.dueDate),
      rs(r.period.rentPaise),
      rs(charges),
      rs(r.period.expectedPaise),
      rs(r.paidPaise),
      rs(r.pendingPaise),
      STATUS_LABEL[r.status],
    ];
  });
  const monthSheet: ReportSheet = {
    name: 'Rent by month',
    rows: [
      ['Tenant', 'Phone', 'Property', 'Unit', 'Month', 'From', 'To', 'Due date', 'Rent (Rs)', 'Other charges (Rs)', 'Expected (Rs)', 'Paid (Rs)', 'Pending (Rs)', 'Status'],
      ...monthRows,
      ['Total', '', '', '', '', '', '', '', '', '', rs(expected), rs(paidTowards), rs(pending), ''],
    ],
    columnWidths: [22, 16, 20, 10, 16, 13, 13, 13, 12, 14, 14, 12, 13, 10],
    boldRows: [0, monthRows.length + 1],
    freezeRows: 1,
  };

  // --- Payments received in range ---
  const periodLabelById = new Map(periods.map(p => [p.id as string, periodKeyLabel(p.key)]));
  const received = input.payments
    .filter(p => !p.voided && ownTenancyIds.has(p.tenancyId) && p.paidOn >= from && p.paidOn <= to)
    .sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : 0));
  let receivedTotal = 0;
  const paymentRows = received.map(p => {
    const t = tenancyById.get(p.tenancyId);
    const [property, unit] = where(t);
    receivedTotal += p.amountPaise;
    const months = p.allocations.map(a => periodLabelById.get(a.rentPeriodId)).filter((s): s is string => !!s);
    return [
      formatCalendarDate(p.paidOn),
      t?.tenantName ?? '',
      t?.tenantPhone ?? '',
      property,
      unit,
      rs(p.amountPaise),
      METHOD_LABEL[p.method],
      months.join(', ') || 'Advance / unallocated',
      p.note ?? '',
    ];
  });
  const paymentsSheet: ReportSheet = {
    name: 'Payments',
    rows: [
      ['Date', 'Tenant', 'Phone', 'Property', 'Unit', 'Amount (Rs)', 'Method', 'For month(s)', 'Note'],
      ...paymentRows,
      ['Total', '', '', '', '', rs(receivedTotal), '', '', ''],
    ],
    columnWidths: [13, 22, 16, 20, 10, 13, 14, 28, 30],
    boldRows: [0, paymentRows.length + 1],
    freezeRows: 1,
  };

  // --- Tenants who lived there during the range ---
  const tenants = input.tenancies
    .filter(t => t.moveInDate <= to && (!t.moveOutDate || t.moveOutDate >= from))
    .sort((a, b) => a.tenantName.localeCompare(b.tenantName));
  const tenantRows = tenants.map(t => {
    const [property, unit] = where(t);
    const rows = inRange.filter(r => r.period.tenancyId === t.id);
    const rentAsOf = to < today ? to : today;
    return [
      t.tenantName,
      t.tenantPhone,
      property,
      unit,
      formatCalendarDate(t.moveInDate),
      t.moveOutDate ? formatCalendarDate(t.moveOutDate) : '',
      t.status === 'ended' ? 'Moved out' : 'Active',
      rs(rentOn(t, rentAsOf < t.moveInDate ? t.moveInDate : rentAsOf)),
      rs(t.depositPaise),
      rs(rows.reduce((n, r) => n + r.period.expectedPaise, 0)),
      rs(rows.reduce((n, r) => n + r.paidPaise, 0)),
      rs(rows.reduce((n, r) => n + r.pendingPaise, 0)),
    ];
  });
  const tenantsSheet: ReportSheet = {
    name: 'Tenants',
    rows: [
      ['Tenant', 'Phone', 'Property', 'Unit', 'Move-in', 'Move-out', 'Status', 'Monthly rent (Rs)', 'Deposit (Rs)', 'Expected (Rs)', 'Paid (Rs)', 'Pending (Rs)'],
      ...tenantRows,
    ],
    columnWidths: [22, 16, 20, 10, 13, 13, 11, 16, 13, 14, 12, 13],
    boldRows: [0],
    freezeRows: 1,
  };

  // --- Summary ---
  const summary: ReportSheet = {
    name: 'Summary',
    rows: [
      ['UnitHub rent report'],
      [],
      ['From', formatCalendarDate(from)],
      ['To', formatCalendarDate(to)],
      ['Generated on', formatCalendarDate(today)],
      [],
      ['Tenants', String(tenants.length)],
      ['Rent months', String(inRange.length)],
      ['Expected rent (Rs)', rs(expected)],
      ['Paid towards those months (Rs)', rs(paidTowards)],
      ['Pending (Rs)', rs(pending)],
      ['Payments received in this period (Rs)', rs(receivedTotal)],
      [],
      ['"Paid towards those months" counts payments for the months in range, whenever they were paid.'],
      ['"Payments received" counts money received between the From and To dates, for any month.'],
    ],
    columnWidths: [38, 18],
    boldRows: [0],
  };

  return [summary, monthSheet, paymentsSheet, tenantsSheet];
}
