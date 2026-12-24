import { formatCalendarDate, type CalendarDate } from '../dates';
import { currencyLabel, type Paise } from '../money';
import type { ReportSheet } from './rentReport';

/**
 * "Download all my data" — a plain backup of everything an account holds,
 * one sheet per kind of record, so an owner or tenant can keep their own
 * copy outside the app. Amounts are in rupees; dates are written out.
 * Pure: the caller fetches the docs (lib/dataExport.ts).
 */

type Rupees = number;
const rs = (p: Paise | number | null | undefined): Rupees | null => (p == null ? null : Math.round(p) / 100);
const d = (c: CalendarDate | string | null | undefined) => (c ? formatCalendarDate(c as CalendarDate) : '');
const ts = (t: { toDate: () => Date } | null | undefined) =>
  t ? t.toDate().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '';

export interface OwnerExportData {
  properties: ReadonlyArray<{ id: string; name: string; addressLine: string; city: string; status: string }>;
  units: ReadonlyArray<{ id: string; propertyId: string; label: string; bhkType?: string | undefined; status: string }>;
  tenancies: ReadonlyArray<{
    id: string;
    unitId: string;
    tenantName: string;
    tenantPhone: string;
    moveInDate: string;
    moveOutDate: string | null;
    status: string;
    depositPaise: number;
    dueDay: number;
    rentRevisions: ReadonlyArray<{ effectiveFrom: string; rentPaise: number }>;
    agreementEndDate?: string | null | undefined;
  }>;
  periods: ReadonlyArray<{ tenancyId: string; key: string; dueDate: string; expectedPaise: number; paidPaise: number; status: string }>;
  payments: ReadonlyArray<{
    tenancyId: string;
    paidOn: string;
    amountPaise: number;
    method: string;
    note?: string | undefined;
    voided?: boolean | undefined;
    voidReason?: string | undefined;
  }>;
  expenses: ReadonlyArray<{ date: string; category: string; amountPaise: number; note?: string | undefined }>;
  repairs: ReadonlyArray<RepairRow>;
}

export interface TenantExportData {
  tenancies: OwnerExportData['tenancies'];
  payments: OwnerExportData['payments'];
  personalExpenses: ReadonlyArray<{ date: string; category: string; amountPaise: number; note?: string | undefined }>;
  repairs: ReadonlyArray<RepairRow>;
  notes?: ReadonlyArray<NoteRow>;
}

interface NoteRow {
  text: string;
  items: ReadonlyArray<{ text: string; done: boolean }>;
  pinned: boolean;
  updatedAt: { toDate: () => Date } | null;
}

function notesSheet(notes: readonly NoteRow[]): ReportSheet {
  return sheet(
    'My notes',
    ['Last changed', 'Pinned', 'Note', 'Checklist'],
    [...notes]
      .sort((a, b) => (b.updatedAt?.toDate().getTime() ?? 0) - (a.updatedAt?.toDate().getTime() ?? 0))
      .map(n => [ts(n.updatedAt), n.pinned ? 'Yes' : '', n.text, n.items.map(i => `${i.done ? '[x]' : '[ ]'} ${i.text}`).join('\n')]),
    [14, 8, 48, 40],
  );
}

interface RepairRow {
  tenancyId: string;
  title: string;
  status: string;
  reportedAt: { toDate: () => Date };
  completedAt: { toDate: () => Date } | null;
  completedBy: string | null;
  costPaise?: number | null | undefined;
  tenantCostPaise?: number | null | undefined;
}

const sheet = (name: string, header: string[], rows: Array<Array<string | number | null>>, widths: number[]): ReportSheet => ({
  name,
  rows: [header, ...rows],
  boldRows: [0],
  freezeRows: 1,
  columnWidths: widths,
});

function currentRent(t: OwnerExportData['tenancies'][number]): number | null {
  const sorted = [...t.rentRevisions].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1));
  return rs(sorted[sorted.length - 1]?.rentPaise);
}

function tenantsSheet(tenancies: OwnerExportData['tenancies'], unitName: (id: string) => string): ReportSheet {
  return sheet(
    'Tenants',
    ['Tenant', 'Phone', 'Unit', 'Move-in', 'Move-out', 'Status', `Rent (${currencyLabel()}/month)`, `Deposit (${currencyLabel()})`, 'Due day', 'Agreement ends'],
    tenancies.map(t => [
      t.tenantName,
      t.tenantPhone,
      unitName(t.unitId),
      d(t.moveInDate),
      d(t.moveOutDate),
      t.status === 'active' ? 'Current' : 'Moved out',
      currentRent(t),
      rs(t.depositPaise),
      t.dueDay,
      d(t.agreementEndDate ?? null),
    ]),
    [22, 16, 14, 13, 13, 11, 14, 12, 8, 14],
  );
}

function paymentsSheet(payments: OwnerExportData['payments'], tenantName: (id: string) => string): ReportSheet {
  return sheet(
    'Payments',
    ['Paid on', 'Tenant', `Amount (${currencyLabel()})`, 'Method', 'Note', 'Voided'],
    [...payments]
      .sort((a, b) => (a.paidOn < b.paidOn ? 1 : -1))
      .map(p => [d(p.paidOn), tenantName(p.tenancyId), rs(p.amountPaise), p.method.toUpperCase(), p.note ?? '', p.voided ? `Yes — ${p.voidReason ?? ''}` : '']),
    [13, 22, 12, 9, 28, 24],
  );
}

function expensesSheet(name: string, list: OwnerExportData['expenses']): ReportSheet {
  return sheet(
    name,
    ['Date', 'Category', `Amount (${currencyLabel()})`, 'Note'],
    [...list].sort((a, b) => (a.date < b.date ? 1 : -1)).map(e => [d(e.date), e.category, rs(e.amountPaise), e.note ?? '']),
    [13, 14, 12, 32],
  );
}

function issuesSheet(repairs: readonly RepairRow[], tenantName: (id: string) => string): ReportSheet {
  return sheet(
    'Issues',
    ['Reported', 'Tenant', 'Issue', 'Status', 'Completed', 'Completed by', `Owner paid (${currencyLabel()})`, `Tenant paid (${currencyLabel()})`],
    [...repairs]
      .sort((a, b) => b.reportedAt.toDate().getTime() - a.reportedAt.toDate().getTime())
      .map(r => [
        ts(r.reportedAt),
        tenantName(r.tenancyId),
        r.title,
        r.status === 'open' ? 'Open' : 'Completed',
        ts(r.completedAt),
        r.completedBy ?? '',
        rs(r.costPaise),
        rs(r.tenantCostPaise),
      ]),
    [13, 20, 28, 11, 13, 12, 13, 13],
  );
}

export function buildOwnerExport(data: OwnerExportData): ReportSheet[] {
  const propertyName = new Map(data.properties.map(p => [p.id, p.name]));
  const unitName = new Map(data.units.map(u => [u.id, `${u.label}${propertyName.get(u.propertyId) ? ` · ${propertyName.get(u.propertyId)}` : ''}`]));
  const tenantName = new Map(data.tenancies.map(t => [t.id, t.tenantName]));
  const tName = (id: string) => tenantName.get(id) ?? '';
  return [
    sheet(
      'Properties',
      ['Property', 'Address', 'City', 'Status'],
      data.properties.map(p => [p.name, p.addressLine, p.city, p.status === 'active' ? 'Active' : 'Archived']),
      [22, 36, 14, 10],
    ),
    sheet(
      'Units',
      ['Unit', 'Property', 'Type', 'Status'],
      data.units.map(u => [u.label, propertyName.get(u.propertyId) ?? '', u.bhkType ?? '', u.status === 'active' ? 'Active' : 'Archived']),
      [12, 22, 10, 10],
    ),
    tenantsSheet(data.tenancies, id => unitName.get(id) ?? ''),
    sheet(
      'Rent by month',
      ['Month', 'Tenant', 'Due', `Expected (${currencyLabel()})`, `Paid (${currencyLabel()})`, 'Status'],
      [...data.periods]
        .sort((a, b) => (a.key < b.key ? 1 : -1))
        .map(p => [p.key, tName(p.tenancyId), d(p.dueDate), rs(p.expectedPaise), rs(p.paidPaise), p.status]),
      [10, 22, 13, 13, 11, 9],
    ),
    paymentsSheet(data.payments, tName),
    expensesSheet('Expenses', data.expenses),
    issuesSheet(data.repairs, tName),
  ];
}

export function buildTenantExport(data: TenantExportData): ReportSheet[] {
  const tenantName = new Map(data.tenancies.map(t => [t.id, t.tenantName]));
  const tName = (id: string) => tenantName.get(id) ?? '';
  return [
    { ...tenantsSheet(data.tenancies, () => ''), name: 'My rentals' },
    { ...paymentsSheet(data.payments, tName), name: 'Rent paid' },
    expensesSheet('My expenses', data.personalExpenses),
    issuesSheet(data.repairs, tName),
    ...(data.notes && data.notes.length > 0 ? [notesSheet(data.notes)] : []),
  ];
}
