import { calendarDate } from '../../dates';
import { rupees } from '../../money';
import { formatVacancyMessage } from '../vacancy';

const today = calendarDate('2026-12-21');

describe('formatVacancyMessage', () => {
  it('formats a full vacancy for WhatsApp', () => {
    expect(
      formatVacancyMessage({
        bhkType: '2 BHK',
        locality: 'Jayanagar 4th Block',
        city: 'Bengaluru',
        floorLabel: 'First floor',
        rentPaise: rupees(15000),
        depositPaise: rupees(50000),
        availableFrom: calendarDate('2027-01-01'),
        today,
        furnishing: 'semi',
        preferred: 'family',
        note: 'Covered parking, 24h water.',
        contactName: 'Suresh',
        contactPhone: '+91 98765 43210',
      }),
    ).toBe(
      [
        '🏠 *2 BHK for rent* — Jayanagar 4th Block, Bengaluru',
        '',
        'Rent: *₹15,000/month*',
        'Deposit: ₹50,000',
        'Floor: First floor',
        'Available: 1 Jan 2027',
        'Furnishing: Semi-furnished',
        'Preferred: Family',
        '',
        'Covered parking, 24h water.',
        '',
        '📞 Contact: Suresh, +91 98765 43210',
      ].join('\n'),
    );
  });

  it('leaves out what was not given, and never prints an empty section', () => {
    expect(formatVacancyMessage({ today })).toBe('🏠 *House for rent*');
    expect(formatVacancyMessage({ today, city: 'Mysuru', contactPhone: '+91 90000 00001' })).toBe(
      '🏠 *House for rent* — Mysuru\n\n📞 Contact: +91 90000 00001',
    );
  });

  it('says "Now" for a date that is today or already past, and hides "Anyone"', () => {
    const msg = formatVacancyMessage({ today, availableFrom: today, preferred: 'any' });
    expect(msg).toContain('Available: Now');
    expect(msg).not.toContain('Preferred');
  });
});
