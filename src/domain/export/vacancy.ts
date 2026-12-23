import { formatCalendarDate, type CalendarDate } from '@domain/dates';
import { formatMoney, type Paise } from '@domain/money';

export type Furnishing = 'unfurnished' | 'semi' | 'full';
export type PreferredTenants = 'any' | 'family' | 'bachelors';

export const FURNISHING_LABEL: Record<Furnishing, string> = {
  unfurnished: 'Unfurnished',
  semi: 'Semi-furnished',
  full: 'Fully furnished',
};

export const PREFERRED_LABEL: Record<PreferredTenants, string> = {
  any: 'Anyone',
  family: 'Family',
  bachelors: 'Bachelors',
};

export interface VacancyInput {
  /** "2 BHK", "Studio"… — falls back to a plain "House" when unset. */
  bhkType?: string;
  /** Area / locality, e.g. "Jayanagar 4th Block". Never the full address. */
  locality?: string;
  city?: string;
  floorLabel?: string;
  rentPaise?: Paise;
  depositPaise?: Paise;
  availableFrom?: CalendarDate;
  /** Today, so an availability date that's already passed reads "Now". */
  today: CalendarDate;
  furnishing?: Furnishing;
  preferred?: PreferredTenants;
  note?: string;
  contactName?: string;
  contactPhone?: string;
}

/**
 * The "Share vacancy" message, formatted for WhatsApp (*bold* renders
 * there; elsewhere the asterisks read fine as plain text). Only the
 * locality and city are ever included — the exact address stays private
 * until the owner chooses to share it with someone who calls. Lines with
 * nothing to say are left out rather than printed empty.
 */
export function formatVacancyMessage(v: VacancyInput): string {
  const what = v.bhkType?.trim() || 'House';
  const where = [v.locality?.trim(), v.city?.trim()].filter(Boolean).join(', ');
  const available =
    v.availableFrom && v.availableFrom > v.today ? formatCalendarDate(v.availableFrom) : v.availableFrom ? 'Now' : undefined;

  const lines: string[] = [`🏠 *${what} for rent*${where ? ` — ${where}` : ''}`, ''];
  if (v.rentPaise !== undefined && v.rentPaise > 0) lines.push(`Rent: *${formatMoney(v.rentPaise)}/month*`);
  if (v.depositPaise !== undefined && v.depositPaise > 0) lines.push(`Deposit: ${formatMoney(v.depositPaise)}`);
  if (v.floorLabel?.trim()) lines.push(`Floor: ${v.floorLabel.trim()}`);
  if (available) lines.push(`Available: ${available}`);
  if (v.furnishing) lines.push(`Furnishing: ${FURNISHING_LABEL[v.furnishing]}`);
  if (v.preferred && v.preferred !== 'any') lines.push(`Preferred: ${PREFERRED_LABEL[v.preferred]}`);
  if (v.note?.trim()) lines.push('', v.note.trim());

  const contact = [v.contactName?.trim(), v.contactPhone?.trim()].filter(Boolean).join(', ');
  if (contact) lines.push('', `📞 Contact: ${contact}`);

  // Collapse the blank separator left behind when a section was empty.
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
