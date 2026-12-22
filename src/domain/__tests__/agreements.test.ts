import { calendarDate } from '@domain/dates';
import { agreementDueLabel, agreementsEndingSoon } from '@domain/rent/agreements';

const t = (id: string, end: string | null, status = 'active') => ({
  id,
  tenantName: id,
  status,
  agreementEndDate: end === null ? null : calendarDate(end),
});

describe('agreementsEndingSoon', () => {
  const today = calendarDate('2026-12-22');

  it('lists current agreements ending within 30 days, or already ended, soonest first', () => {
    const out = agreementsEndingSoon(
      [t('later', '2027-03-01'), t('soon', '2027-01-10'), t('lapsed', '2026-12-19'), t('none', null), t('moved', '2026-12-30', 'ended')],
      today,
    );
    expect(out.map(a => a.tenancyId)).toEqual(['lapsed', 'soon']);
    expect(out[0]!.daysLeft).toBe(-3);
    expect(out[1]!.daysLeft).toBe(19);
  });
});

describe('agreementDueLabel', () => {
  it('reads naturally', () => {
    expect(agreementDueLabel(0)).toBe('ends today');
    expect(agreementDueLabel(1)).toBe('ends in 1 day');
    expect(agreementDueLabel(12)).toBe('ends in 12 days');
    expect(agreementDueLabel(-3)).toBe('ended 3 days ago');
  });
});
