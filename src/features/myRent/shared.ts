import type { BadgeTone } from '@ui/components/Badge';
import type { MyRentalDoc, MyRentPaymentDoc } from '@data/schemas/myRent';
import type { MyRental, MyRentPayment } from '@domain/rent/myRent';

export const STATUS_TONE: Record<'paid' | 'partial' | 'pending', BadgeTone> = {
  paid: 'success',
  partial: 'warning',
  pending: 'danger',
};
export const STATUS_LABEL: Record<'paid' | 'partial' | 'pending', string> = {
  paid: 'Paid ✓',
  partial: 'Partial',
  pending: 'Pending',
};

export function toMyRental(doc: MyRentalDoc): MyRental {
  return {
    id: doc.id,
    rentPaise: doc.rentPaise,
    startDate: doc.startDate,
    dueDay: doc.dueDay,
    ...(doc.endDate ? { endDate: doc.endDate } : {}),
  };
}

export function toMyRentPayment(doc: MyRentPaymentDoc): MyRentPayment {
  return {
    id: doc.id,
    rentalId: doc.rentalId,
    monthKey: doc.monthKey,
    amountPaise: doc.amountPaise,
    paidOn: doc.paidOn,
    method: doc.method,
    ...(doc.note ? { note: doc.note } : {}),
  };
}
