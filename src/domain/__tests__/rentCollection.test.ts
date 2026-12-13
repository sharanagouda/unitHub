import { calendarDate } from '@domain/dates';
import { collectingPeriodKey, DEFAULT_RENT_COLLECTION } from '@domain/rent/collection';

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
