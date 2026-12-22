import { buildOwnerExport, buildTenantExport } from '@domain/export/dataExport';

const at = (iso: string) => ({ toDate: () => new Date(iso) });
const tenancy = {
  id: 't1',
  unitId: 'u1',
  tenantName: 'Rahul',
  tenantPhone: '+919876543210',
  moveInDate: '2026-03-12',
  moveOutDate: null,
  status: 'active',
  depositPaise: 5_400_000,
  dueDay: 5,
  rentRevisions: [
    { effectiveFrom: '2026-03-12', rentPaise: 1_800_000 },
    { effectiveFrom: '2026-11-01', rentPaise: 1_900_000 },
  ],
  agreementEndDate: '2027-02-11',
};
const repair = {
  tenancyId: 't1',
  title: 'Tap leak',
  status: 'completed',
  reportedAt: at('2026-11-02T10:00:00+05:30'),
  completedAt: at('2026-11-04T10:00:00+05:30'),
  completedBy: 'owner',
  costPaise: 50_000,
  tenantCostPaise: null,
};

describe('buildOwnerExport', () => {
  const sheets = buildOwnerExport({
    properties: [{ id: 'p1', name: 'Green Villa', addressLine: '12 MG Road', city: 'Bengaluru', status: 'active' }],
    units: [{ id: 'u1', propertyId: 'p1', label: 'G-01', bhkType: '2 BHK', status: 'active' }],
    tenancies: [tenancy],
    periods: [{ tenancyId: 't1', key: '2026-11', dueDate: '2026-11-05', expectedPaise: 1_900_000, paidPaise: 1_900_000, status: 'paid' }],
    payments: [{ tenancyId: 't1', paidOn: '2026-12-04', amountPaise: 1_900_000, method: 'upi' }],
    expenses: [{ date: '2026-11-04', category: 'repairs', amountPaise: 50_000, note: 'Tap leak' }],
    repairs: [repair],
  });
  const byName = Object.fromEntries(sheets.map(s => [s.name, s.rows]));

  it('has one sheet per kind of record', () => {
    expect(sheets.map(s => s.name)).toEqual(['Properties', 'Units', 'Tenants', 'Rent by month', 'Payments', 'Expenses', 'Issues']);
  });

  it('writes amounts in rupees, the current rent, and readable names', () => {
    expect(byName.Tenants![1]).toEqual(['Rahul', '+919876543210', 'G-01 · Green Villa', '12 Mar 2026', '', 'Current', 19000, 54000, 5, '11 Feb 2027']);
    expect(byName.Payments![1]).toEqual(['4 Dec 2026', 'Rahul', 19000, 'UPI', '', '']);
    expect(byName.Issues![1]).toEqual(['2 Nov 2026', 'Rahul', 'Tap leak', 'Completed', '4 Nov 2026', 'owner', 500, null]);
  });
});

describe('buildTenantExport', () => {
  it("covers the tenant's rentals, rent paid, own expenses and issues", () => {
    const sheets = buildTenantExport({
      tenancies: [tenancy],
      payments: [],
      personalExpenses: [{ date: '2026-12-01', category: 'food', amountPaise: 25_000 }],
      repairs: [repair],
    });
    expect(sheets.map(s => s.name)).toEqual(['My rentals', 'Rent paid', 'My expenses', 'Issues']);
    expect(sheets[2]!.rows[1]).toEqual(['1 Dec 2026', 'food', 250, '']);
  });
});
