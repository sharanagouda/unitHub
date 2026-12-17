import {
  addMonthsToKey,
  dueDateInMonth,
  firstOfMonth,
  lastOfMonth,
  toPeriodKey,
  type CalendarDate,
  type PeriodKey,
} from '../dates';
import { asPaymentId, asRentPeriodId, asTenancyId } from '../ids';
import { paise, type Paise } from '../money';
import type { Payment, PeriodLedgerRow, RentPeriodStatus } from '../types';

/**
 * "Rent I pay" — an owner tracking the rent they themselves pay to another
 * landlord (docs/DECISIONS.md #20). Not linked to that landlord's account:
 * a simple monthly ledger on the payer's side, billed per calendar month,
 * full month, due on `dueDay`.
 */
export interface MyRental {
  id: string;
  rentPaise: Paise;
  startDate: CalendarDate;
  endDate?: CalendarDate;
  dueDay: number;
}

export interface MyRentPayment {
  id: string;
  rentalId: string;
  monthKey: PeriodKey;
  amountPaise: Paise;
  paidOn: CalendarDate;
  method: Payment['method'];
  note?: string;
}

export interface MyRentMonth {
  key: PeriodKey;
  from: CalendarDate;
  to: CalendarDate;
  dueDate: CalendarDate;
  rentPaise: Paise;
  paidPaise: Paise;
  pendingPaise: Paise;
  status: RentPeriodStatus;
  /** 1 for the first month of the rental — the receipt number. */
  number: number;
}

function statusFor(expected: number, paid: number): RentPeriodStatus {
  if (paid >= expected) return 'paid';
  return paid > 0 ? 'partial' : 'pending';
}

/** Every month from the start to today (or the end date), newest first. */
export function myRentMonths(rental: MyRental, payments: readonly MyRentPayment[], today: CalendarDate): MyRentMonth[] {
  const last = rental.endDate && rental.endDate < today ? rental.endDate : today;
  if (last < rental.startDate) return [];
  const firstKey = toPeriodKey(rental.startDate);
  const lastKey = toPeriodKey(last);

  const months: MyRentMonth[] = [];
  for (let key = firstKey, n = 1; key <= lastKey; key = addMonthsToKey(key, 1), n++) {
    const paid = payments
      .filter(p => p.rentalId === rental.id && p.monthKey === key)
      .reduce((sum, p) => sum + p.amountPaise, 0);
    months.push({
      key,
      from: firstOfMonth(key),
      to: lastOfMonth(key),
      dueDate: dueDateInMonth(key, rental.dueDay),
      rentPaise: rental.rentPaise,
      paidPaise: paise(paid),
      pendingPaise: paise(Math.max(0, rental.rentPaise - paid)),
      status: statusFor(rental.rentPaise, paid),
      number: n,
    });
  }
  return months.reverse();
}

/** The month a new payment most likely belongs to: the oldest not fully paid, else the latest. */
export function suggestedPaymentMonth(months: readonly MyRentMonth[]): PeriodKey | undefined {
  const unpaid = months.filter(m => m.status !== 'paid');
  return (unpaid[unpaid.length - 1] ?? months[0])?.key;
}

/** Adapts one month to the shared rent-receipt formatter's input shapes. */
export function myRentReceiptInput(
  rental: MyRental,
  month: MyRentMonth,
  payments: readonly MyRentPayment[],
): { row: PeriodLedgerRow; payments: Payment[] } {
  const periodId = asRentPeriodId(`${rental.id}_${month.key}`);
  const tenancyId = asTenancyId(rental.id);
  return {
    row: {
      period: {
        id: periodId,
        tenancyId,
        key: month.key,
        from: month.from,
        to: month.to,
        dueDate: month.dueDate,
        rentPaise: month.rentPaise,
        lineItems: [],
        expectedPaise: month.rentPaise,
      },
      paidPaise: month.paidPaise,
      pendingPaise: month.pendingPaise,
      status: month.status,
    },
    payments: payments
      .filter(p => p.rentalId === rental.id && p.monthKey === month.key)
      .map(p => ({
        id: asPaymentId(p.id),
        tenancyId,
        amountPaise: p.amountPaise,
        paidOn: p.paidOn,
        method: p.method,
        allocations: [{ rentPeriodId: periodId, amountPaise: p.amountPaise }],
      })),
  };
}
