import { doc, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import type { CalendarDate, PeriodKey } from '@domain/dates';
import { asExpenseId, type UserId } from '@domain/ids';
import { ZERO, type Paise } from '@domain/money';
import { planBillSplit } from '@domain/rent/splitBill';
import { expenseDocRef, expensesCol, newBatch, rentPeriodDocRef } from './refs';
import type { ExpenseCategory } from './schemas/expense';
import type { RentPeriodDoc } from './schemas/rentPeriod';
import type { TenancyDoc } from './schemas/tenancy';

export interface SplitInput {
  tenancies: readonly TenancyDoc[];
  /** The owner's stored rent periods (any tenancies; filtered inside). */
  periods: readonly RentPeriodDoc[];
  monthKey: PeriodKey;
  /** What tenants see on their rent, e.g. "Tanker cleaning". */
  label: string;
  today: CalendarDate;
}

/**
 * Saves an owner's expense. With `split`, also adds each tenant's share to
 * their rent period for the month as a line item, all in one batch, so the
 * expense and its shares are written together or not at all. A period that
 * was never written (periods are written lazily, see ensureRentPeriods) is
 * created with the share already on it.
 */
export async function saveExpense(input: {
  ownerId: UserId;
  category: ExpenseCategory;
  amountPaise: Paise;
  date: CalendarDate;
  note?: string;
  split?: SplitInput;
}): Promise<void> {
  const ref = doc(expensesCol());
  const expenseId = asExpenseId(ref.id);

  const plan = input.split
    ? planBillSplit({
        tenancies: input.split.tenancies,
        periods: input.split.periods,
        monthKey: input.split.monthKey,
        label: input.split.label,
        totalPaise: input.amountPaise,
        expenseId,
        today: input.split.today,
      })
    : [];
  if (input.split && plan.length === 0) throw new Error('None of the chosen tenants rent for that month.');

  const expense = {
    id: expenseId,
    ownerId: input.ownerId,
    category: input.category,
    amountPaise: input.amountPaise,
    date: input.date,
    ...(input.note ? { note: input.note } : {}),
    ...(input.split
      ? {
          split: {
            monthKey: input.split.monthKey,
            shares: plan.map(e => ({ tenancyId: e.tenancyId, amountPaise: e.sharePaise })),
          },
        }
      : {}),
    createdAt: serverTimestamp(),
  };

  // A plain expense is one write.
  if (!input.split) {
    await setDoc(expenseDocRef(expenseId), expense);
    return;
  }

  const batch = newBatch();
  batch.set(expenseDocRef(expenseId), expense);
  for (const entry of plan) {
    const tenancy = input.split.tenancies.find(t => t.id === entry.tenancyId);
    if (!tenancy) continue;
    const periodRef = rentPeriodDocRef(entry.period.id);
    if (entry.isNew) {
      batch.set(periodRef, {
        ...entry.period,
        ownerId: tenancy.ownerId,
        tenantUserId: tenancy.tenantUserId,
        accessExpiresAt: tenancy.accessExpiresAt,
        paidPaise: ZERO,
        status: 'pending',
      });
    } else {
      batch.update(periodRef, { lineItems: entry.period.lineItems, expectedPaise: entry.period.expectedPaise });
    }
  }

  await batch.commit();
}
