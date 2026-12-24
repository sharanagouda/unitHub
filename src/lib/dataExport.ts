import { currentT as t } from '@i18n';
import { getDocs, type Query } from '@react-native-firebase/firestore';
import { asUserId } from '@domain/ids';
import { buildOwnerExport, buildTenantExport } from '@domain/export/dataExport';
import { todayIST } from '@domain/dates';
import {
  expensesByOwner,
  notesByUser,
  personalExpensesByTenant,
  propertiesByOwner,
  rentPaymentsByOwner,
  rentPaymentsByTenant,
  rentPeriodsByOwner,
  repairsByOwner,
  repairsByTenant,
  tenanciesByOwner,
  tenanciesByTenant,
  unitsByOwner,
} from '@data/refs';
import { shareXlsx } from './xlsx';

async function all<T>(q: Query<T>): Promise<T[]> {
  const snap = await getDocs(q);
  return (snap?.docs ?? []).map(d => d.data());
}

/**
 * "Download all my data": everything this account holds for the given view,
 * as one Excel file shared through the share sheet — the owner's own backup.
 */
export async function exportAllMyData(uid: string, view: 'owner' | 'tenant'): Promise<void> {
  const id = asUserId(uid);
  const today = todayIST();
  if (view === 'owner') {
    const [properties, units, tenancies, periods, payments, expenses, repairs] = await Promise.all([
      all(propertiesByOwner(id)),
      all(unitsByOwner(id)),
      all(tenanciesByOwner(id)),
      all(rentPeriodsByOwner(id)),
      all(rentPaymentsByOwner(id)),
      all(expensesByOwner(id)),
      all(repairsByOwner(id)),
    ]);
    const sheets = buildOwnerExport({ properties, units, tenancies, periods, payments, expenses, repairs });
    await shareXlsx({ sheets, filename: `UnitHub-my-data-${today}`, title: t('export.myDataTitle') });
    return;
  }
  const [tenancies, payments, personalExpenses, repairs, notes] = await Promise.all([
    all(tenanciesByTenant(id)),
    all(rentPaymentsByTenant(id)),
    all(personalExpensesByTenant(id)),
    all(repairsByTenant(id)),
    all(notesByUser(id)),
  ]);
  const sheets = buildTenantExport({ tenancies, payments, personalExpenses, repairs, notes });
  await shareXlsx({ sheets, filename: `UnitHub-my-rentals-${today}`, title: t('export.myDataTitle') });
}
