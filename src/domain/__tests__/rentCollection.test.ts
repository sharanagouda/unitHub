import { calendarDate, periodKey } from '@domain/dates';
import { collectiblePeriods, collectingPeriodKey, DEFAULT_RENT_COLLECTION } from '@domain/rent/collection';

describe('collectingPeriodKey', () => {
  it('defaults to arrears: in December it collects November', () => {
    expect(DEFAULT_RENT_COLLECTION).toBe('arrears');
    expect(collectingPeriodKey(calendarDate('2026-12-13'))).toBe('2026-11');
  });

  it('crosses the year boundary in January', () => {
    expect(collectingPeriodKey(calendarDate('2027-01-05'), 'arrears')).toBe('2026-12');
  });

  it('advance collects the current month', () => {
    expect(collectingPeriodKey(calendarDate('2026-12-13'), 'advance')).toBe('2026-12');
  });
});

describe('collectiblePeriods', () => {
  const p = (key: string, dueDate: string) => ({ key: periodKey(key), dueDate: calendarDate(dueDate) });
  const periods = [p('2026-10', '2026-10-05'), p('2026-11', '2026-11-05'), p('2026-12', '2026-12-05')];
  const today = calendarDate('2026-12-22');

  it('after the month: hides December in December, and November falls due in December', () => {
    const out = collectiblePeriods(periods, today, 'arrears', false);
    expect(out.map(x => x.key)).toEqual(['2026-10', '2026-11']);
    expect(out[1]!.dueDate).toBe('2026-12-05');
  });

  it('in advance: shows December, due dates unchanged', () => {
    const out = collectiblePeriods(periods, today, 'advance', false);
    expect(out.map(x => x.key)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(out[2]!.dueDate).toBe('2026-12-05');
  });

  it('an ended tenancy keeps its last month', () => {
    expect(collectiblePeriods(periods, today, 'arrears', true)).toHaveLength(3);
  });
});
