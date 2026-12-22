import { electricityBills, latestReading } from '../electricity';
import type { CalendarDate } from '../dates';

const r = (id: string, date: string, reading: number, ratePaise = 800) => ({
  id, date: date as CalendarDate, reading, ratePaise,
});

describe('electricityBills', () => {
  it('needs two readings for a bill', () => {
    expect(electricityBills([])).toEqual([]);
    expect(electricityBills([r('a', '2026-11-01', 100)])).toEqual([]);
  });

  it('bills units used times the closing rate, newest first', () => {
    const bills = electricityBills([
      r('b', '2026-12-01', 220.5, 850),
      r('a', '2026-11-01', 100),
      r('c', '2027-01-01', 300.5, 850),
    ]);
    expect(bills.map(b => b.readingId)).toEqual(['c', 'b']);
    expect(bills[1]).toMatchObject({
      fromDate: '2026-11-01', toDate: '2026-12-01', unitsUsed: 120.5, ratePaise: 850, amountPaise: 102425,
    });
    expect(bills[0]).toMatchObject({ unitsUsed: 80, amountPaise: 68000 });
  });

  it('does not guess a bill when the meter goes backwards', () => {
    const [bill] = electricityBills([r('a', '2026-11-01', 500), r('b', '2026-12-01', 20)]);
    expect(bill).toMatchObject({ unitsUsed: null, amountPaise: null });
  });

  it('keeps float noise out of units', () => {
    const [bill] = electricityBills([r('a', '2026-11-01', 0.1), r('b', '2026-12-01', 0.3, 100)]);
    expect(bill!.unitsUsed).toBe(0.2);
    expect(bill!.amountPaise).toBe(20);
  });
});

describe('latestReading', () => {
  it('picks the latest date, later entries winning a tie', () => {
    expect(latestReading([])).toBeUndefined();
    expect(latestReading([r('a', '2026-12-01', 1), r('b', '2026-11-01', 2), r('c', '2026-12-01', 3)])?.id).toBe('c');
  });
});
