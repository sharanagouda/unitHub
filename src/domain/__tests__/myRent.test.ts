import { calendarDate, periodKey } from '@domain/dates';
import { formatRentReceiptHtml } from '@domain/export/invoice';
import { rupees } from '@domain/money';
import { myRentMonths, myRentReceiptInput, suggestedPaymentMonth, type MyRentPayment, type MyRental } from '@domain/rent/myRent';

const d = calendarDate;
const rental: MyRental = { id: 'r1', rentPaise: rupees(7_000), startDate: d('2026-09-15'), dueDay: 5 };

function pay(monthKey: string, amount: number, over: Partial<MyRentPayment> = {}): MyRentPayment {
  return {
    id: `p-${monthKey}-${amount}`,
    rentalId: 'r1',
    monthKey: periodKey(monthKey),
    amountPaise: rupees(amount),
    paidOn: d(`${monthKey}-28`),
    method: 'upi',
    ...over,
  };
}

describe('myRentMonths', () => {
  it('lists every calendar month from the start to today, newest first, numbered from 1', () => {
    const months = myRentMonths(rental, [], d('2026-12-17'));
    expect(months.map(m => [m.key, m.number])).toEqual([
      ['2026-12', 4],
      ['2026-11', 3],
      ['2026-10', 2],
      ['2026-09', 1],
    ]);
    expect(months[3]?.dueDate).toBe('2026-09-05');
  });

  it('sums payments per month into paid / pending / status, ignoring other rentals', () => {
    const months = myRentMonths(
      rental,
      [pay('2026-09', 7_000), pay('2026-10', 3_000), pay('2026-10', 1_000), pay('2026-11', 7_000, { rentalId: 'other' })],
      d('2026-11-20'),
    );
    expect(months.map(m => [m.key, m.paidPaise / 100, m.pendingPaise / 100, m.status])).toEqual([
      ['2026-11', 0, 7000, 'pending'],
      ['2026-10', 4000, 3000, 'partial'],
      ['2026-09', 7000, 0, 'paid'],
    ]);
  });

  it('stops at the move-out date, and is empty before the start', () => {
    expect(myRentMonths({ ...rental, endDate: d('2026-10-31') }, [], d('2026-12-17')).map(m => m.key)).toEqual([
      '2026-10',
      '2026-09',
    ]);
    expect(myRentMonths(rental, [], d('2026-09-01'))).toEqual([]);
  });
});

describe('suggestedPaymentMonth', () => {
  it('picks the oldest month not fully paid, else the latest', () => {
    const today = d('2026-11-20');
    expect(suggestedPaymentMonth(myRentMonths(rental, [pay('2026-09', 7_000)], today))).toBe('2026-10');
    expect(
      suggestedPaymentMonth(myRentMonths(rental, [pay('2026-09', 7_000), pay('2026-10', 7_000), pay('2026-11', 7_000)], today)),
    ).toBe('2026-11');
  });
});

describe('myRentReceiptInput', () => {
  it('feeds the standard receipt with that month and its payments', () => {
    const payments = [pay('2026-10', 7_000, { paidOn: d('2026-10-03') })];
    const month = myRentMonths(rental, payments, d('2026-12-17')).find(m => m.key === '2026-10')!;
    const input = myRentReceiptInput(rental, month, payments);
    const html = formatRentReceiptHtml(input.row, input.payments, {
      tenantName: 'Sharan',
      ownerName: 'P Saraswathamma',
      ownerPan: 'ABCDE1234F',
      propertyAddress: '749, Sainagar road',
      receiptNo: month.number,
      generatedOn: d('2026-12-17'),
    }).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(html).toContain('RENT RECEIPT October 2026');
    expect(html).toContain('Receipt No: 2');
    expect(html).toContain('Date: Oct 03 2026');
    expect(html).toContain('Received sum of INR Rs.7000 from Sharan');
    expect(html).toContain('PAN: ABCDE1234F');
  });
});
