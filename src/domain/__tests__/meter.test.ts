import { splitMeterBillAcrossUnits } from '../meter';
import { asUnitId } from '../ids';
import { paise, sum, ZERO } from '../money';

const u = (s: string) => asUnitId(s);

describe('splitMeterBillAcrossUnits', () => {
  it('splits evenly when the bill divides exactly', () => {
    const shares = splitMeterBillAcrossUnits(paise(300), [u('a'), u('b'), u('c')]);
    expect(shares.map(s => s.amountPaise)).toEqual([100, 100, 100]);
  });

  it('gives the remainder one paisa at a time to the earliest units in order', () => {
    const shares = splitMeterBillAcrossUnits(paise(100), [u('a'), u('b'), u('c')]);
    expect(shares).toEqual([
      { unitId: u('a'), amountPaise: 34 },
      { unitId: u('b'), amountPaise: 33 },
      { unitId: u('c'), amountPaise: 33 },
    ]);
  });

  it('never drops or invents a paisa — sum always equals the total', () => {
    const cases: ReadonlyArray<readonly [number, number]> = [
      [300, 3],
      [100, 3],
      [1, 7],
      [3, 5],
      [1_800_000, 11],
    ];
    for (const [total, count] of cases) {
      const shares = splitMeterBillAcrossUnits(
        paise(total),
        Array.from({ length: count }, (_, i) => u(`u${i}`)),
      );
      expect(sum(shares.map(s => s.amountPaise))).toBe(total);
    }
  });

  it('a single unit on the meter gets the whole bill', () => {
    const shares = splitMeterBillAcrossUnits(paise(1_234), [u('a')]);
    expect(shares).toEqual([{ unitId: u('a'), amountPaise: 1_234 }]);
  });

  it('a total smaller than the unit count spreads one paisa each to the first few units', () => {
    const shares = splitMeterBillAcrossUnits(paise(3), [u('a'), u('b'), u('c'), u('d'), u('e')]);
    expect(shares.map(s => s.amountPaise)).toEqual([1, 1, 1, 0, 0]);
  });

  it('a zero bill splits to zero for every unit', () => {
    const shares = splitMeterBillAcrossUnits(ZERO, [u('a'), u('b')]);
    expect(shares.map(s => s.amountPaise)).toEqual([0, 0]);
  });

  it('throws rather than silently drop the bill when there are no units', () => {
    expect(() => splitMeterBillAcrossUnits(paise(100), [])).toThrow();
  });

  it('throws on a negative bill rather than let JS modulo produce a negative share', () => {
    expect(() => splitMeterBillAcrossUnits(paise(-100), [u('a'), u('b')])).toThrow();
  });
});
