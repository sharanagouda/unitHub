import { calendarDate, periodKey } from '../../dates';
import { ZERO, paise, rupees } from '../../money';
import { asPaymentId, asRentPeriodId, asTenancyId } from '../../ids';
import { formatReceiptAmount, formatReceiptDate, formatRentReceiptHtml } from '../invoice';
import type { Payment, PeriodLedgerRow, RentPeriod } from '../../types';

const d = (s: string) => calendarDate(s);
const PERIOD_ID = asRentPeriodId('t1_2021-12');

function period(over: Partial<RentPeriod> = {}): RentPeriod {
  return {
    id: PERIOD_ID,
    tenancyId: asTenancyId('t1'),
    key: periodKey('2021-12'),
    from: d('2021-12-01'),
    to: d('2021-12-31'),
    dueDate: d('2021-12-05'),
    rentPaise: rupees(7_000),
    lineItems: [],
    expectedPaise: rupees(7_000),
    ...over,
  };
}

function paidRow(over: Partial<PeriodLedgerRow> = {}): PeriodLedgerRow {
  return { period: period(), paidPaise: rupees(7_000), pendingPaise: ZERO, status: 'paid', ...over };
}

function payment(over: Partial<Payment> = {}): Payment {
  return {
    id: asPaymentId('p1'),
    tenancyId: asTenancyId('t1'),
    amountPaise: rupees(7_000),
    paidOn: d('2021-12-29'),
    method: 'cash',
    allocations: [{ rentPeriodId: PERIOD_ID, amountPaise: rupees(7_000) }],
    ...over,
  };
}

const META = {
  tenantName: 'K SHASHIKUMAR',
  unitLabel: '749',
  propertyAddress: 'Sainagar road, Nerarluru village and post, Anekal tq, Attibele hob, Bangalore 562107',
  ownerName: 'P Saraswathamma',
  receiptNo: 1,
  generatedOn: d('2021-12-29'),
};

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('formatReceiptDate / formatReceiptAmount', () => {
  it('formats dates as "Dec 01 2021"', () => {
    expect(formatReceiptDate(d('2021-12-01'))).toBe('Dec 01 2021');
    expect(formatReceiptDate(d('2026-03-15'))).toBe('Mar 15 2026');
  });

  it('formats amounts as "Rs.7000", adding paise only when present', () => {
    expect(formatReceiptAmount(rupees(7_000))).toBe('Rs.7000');
    expect(formatReceiptAmount(paise(700_050))).toBe('Rs.7000.50');
  });
});

describe('formatRentReceiptHtml', () => {
  it('fills the standard receipt with the dynamic values', () => {
    const t = text(formatRentReceiptHtml(paidRow(), [payment()], META));
    expect(t).toContain('RENT RECEIPT December 2021');
    expect(t).toContain('Receipt No: 1');
    expect(t).toContain('Generated on UnitHub');
    expect(t).toContain('Date: Dec 29 2021');
    expect(t).toContain(
      'Received sum of INR Rs.7000 from K SHASHIKUMAR towards the rent of property located at 749, Sainagar road, Nerarluru village and post, Anekal tq, Attibele hob, Bangalore 562107 for the period from Dec 01 2021 to Dec 31 2021',
    );
    expect(t).toContain('P Saraswathamma');
    expect(t).toContain('(Landlord)');
  });

  it('is Provisional when dated before the period ends, as in the paper sample', () => {
    expect(formatRentReceiptHtml(paidRow(), [payment()], META)).toContain('Provisional');
  });

  it('is not Provisional once fully paid on or after the period end', () => {
    const html = formatRentReceiptHtml(paidRow(), [payment({ paidOn: d('2022-01-03') })], META);
    expect(html).not.toContain('Provisional');
    expect(text(html)).toContain('Date: Jan 03 2022');
  });

  it('is Provisional and shows only the amount received when partly paid', () => {
    const row = paidRow({ paidPaise: rupees(4_000), pendingPaise: rupees(3_000), status: 'partial' });
    const pay = payment({
      amountPaise: rupees(4_000),
      paidOn: d('2022-01-05'),
      allocations: [{ rentPeriodId: PERIOD_ID, amountPaise: rupees(4_000) }],
    });
    const html = formatRentReceiptHtml(row, [pay], META);
    expect(html).toContain('Provisional');
    expect(text(html)).toContain('INR Rs.4000 from');
  });

  it('dates the receipt by the latest non-voided payment towards the period', () => {
    const early = payment({ id: asPaymentId('a'), paidOn: d('2022-01-02') });
    const late = payment({ id: asPaymentId('b'), paidOn: d('2022-01-10') });
    const voided = payment({ id: asPaymentId('c'), paidOn: d('2022-01-20'), voided: true });
    expect(text(formatRentReceiptHtml(paidRow(), [early, late, voided], META))).toContain('Date: Jan 10 2022');
  });

  it('falls back to the generation date when no payment is recorded', () => {
    const row = paidRow({ paidPaise: ZERO, pendingPaise: rupees(7_000), status: 'pending' });
    expect(text(formatRentReceiptHtml(row, [], { ...META, generatedOn: d('2022-01-15') }))).toContain('Date: Jan 15 2022');
  });

  it('leaves a blank signature line when the owner has no name', () => {
    const noOwner = { tenantName: META.tenantName, receiptNo: 1, generatedOn: META.generatedOn };
    const html = formatRentReceiptHtml(paidRow(), [payment()], noOwner);
    expect(html).toContain('class="blank"');
    expect(text(html)).toContain('(Landlord)');
  });

  it('omits "located at" when no address is known', () => {
    const t = text(formatRentReceiptHtml(paidRow(), [payment()], { tenantName: 'Rahul', receiptNo: 3, generatedOn: d('2021-12-29') }));
    expect(t).toContain('towards the rent of property for the period');
    expect(t).toContain('Receipt No: 3');
  });

  it("prints the landlord's PAN after (Landlord) when set", () => {
    const t = text(formatRentReceiptHtml(paidRow(), [payment()], { ...META, ownerPan: 'ABCDE1234F' }));
    expect(t.replace(/&nbsp;/g, ' ')).toMatch(/P Saraswathamma\s+\(Landlord\)\s+PAN: ABCDE1234F/);
  });

  it('prints a blank PAN line to fill in by hand when not set or blank', () => {
    for (const html of [
      formatRentReceiptHtml(paidRow(), [payment()], META),
      formatRentReceiptHtml(paidRow(), [payment()], { ...META, ownerPan: '  ' }),
    ]) {
      expect(html).toContain('PAN: <span class="blank pan-blank"></span>');
    }
  });

  it('escapes tenant-supplied text', () => {
    const html = formatRentReceiptHtml(paidRow(), [payment()], { ...META, tenantName: 'Rahul <script>alert(1)</script>' });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('lists extra charges, such as a share of a split bill, under the period', () => {
    const charged = period({
      lineItems: [{ label: 'Tanker cleaning', amountPaise: rupees(500) }],
      expectedPaise: rupees(7_500),
    });
    const html = formatRentReceiptHtml(paidRow({ period: charged, paidPaise: rupees(7_500) }), [payment()], META);
    expect(html).toContain('(Rent ₹7,000 + Tanker cleaning ₹500)');
  });

  it('adds no charges line when there are none', () => {
    expect(formatRentReceiptHtml(paidRow(), [payment()], META)).not.toContain('Rent ₹7,000 +');
  });
});
