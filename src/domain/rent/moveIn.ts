import { formatCalendarDate, periodKeyLabel, toPeriodKey, type CalendarDate } from '../dates';
import type { Payment, RentPeriod, Tenancy } from '../types';
import { withCharges, type RecurringCharge } from './charges';
import { generateRentPeriods } from './periods';

export type MoveInChange<P extends RentPeriod> =
  | { ok: false; reason: string }
  | {
      ok: true;
      tenancy: Pick<Tenancy, 'moveInDate' | 'rentRevisions'> & { charges: RecurringCharge[] };
      /** Stored months that fall outside the new dates. Nothing is paid on them. */
      deletes: P[];
      /** Stored months kept, with their dates, rent and charges redone. */
      updates: P[];
    };

/**
 * Correcting a wrongly entered move-in date. The tenancy's first rent and
 * the charges that started at move-in move with it; stored months that no
 * longer fall in the tenancy go; the old and new first months get their
 * dates and (prorated) rent redone. Months before the old move-in are not
 * written here: the Ledger fills them in when it next opens.
 *
 * Refused when a month that would go has a payment or a split bill share on
 * it — the owner voids or moves those first — or when a later rent change
 * would come before the new move-in.
 */
export function planMoveInChange<P extends RentPeriod>(
  tenancy: Tenancy,
  stored: readonly P[],
  payments: readonly Payment[],
  newMoveIn: CalendarDate,
  today: CalendarDate,
): MoveInChange<P> {
  const oldKey = toPeriodKey(tenancy.moveInDate);
  const newKey = toPeriodKey(newMoveIn);
  if (tenancy.moveOutDate && newMoveIn > tenancy.moveOutDate) {
    return { ok: false, reason: 'The move-in date must be before the move-out date.' };
  }

  const revisions = [...tenancy.rentRevisions].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1));
  const [first, ...later] = revisions;
  const blocking = later.find(r => r.effectiveFrom <= newMoveIn);
  if (blocking) {
    return {
      ok: false,
      reason: `The rent changed on ${formatCalendarDate(blocking.effectiveFrom)}. Pick a move-in date before that, or remove that rent change first.`,
    };
  }
  const rentRevisions = first ? [{ ...first, effectiveFrom: newMoveIn }, ...later] : [];

  // Charges entered with the tenant start at move-in, so they move with it.
  const charges = (tenancy.charges ?? []).flatMap(c => {
    if (c.toKey !== undefined && c.toKey < newKey) return [];
    return [c.fromKey === oldKey || c.fromKey < newKey ? { ...c, fromKey: newKey } : c];
  });

  const next: Tenancy = { ...tenancy, moveInDate: newMoveIn, rentRevisions, charges };
  const asOf = tenancy.status === 'ended' && tenancy.moveOutDate ? tenancy.moveOutDate : today;
  const regenerated = new Map(generateRentPeriods(next, asOf).map(p => [p.id as string, p]));

  const paidOn = new Set(
    payments.filter(p => !p.voided).flatMap(p => p.allocations.filter(a => a.amountPaise > 0).map(a => a.rentPeriodId as string)),
  );

  const deletes: P[] = [];
  const updates: P[] = [];
  const blocked: string[] = [];
  for (const p of stored) {
    const regen = regenerated.get(p.id);
    if (!regen) {
      if (paidOn.has(p.id) || p.lineItems.some(li => li.expenseId !== undefined)) blocked.push(periodKeyLabel(p.key));
      else deletes.push(p);
      continue;
    }
    const boundary = p.key === oldKey || p.key === newKey;
    const base = boundary ? { ...p, from: regen.from, to: regen.to, dueDate: regen.dueDate, rentPaise: regen.rentPaise } : p;
    const redone = withCharges(base, charges);
    const changed =
      redone.from !== p.from ||
      redone.to !== p.to ||
      redone.rentPaise !== p.rentPaise ||
      redone.expectedPaise !== p.expectedPaise ||
      JSON.stringify(redone.lineItems) !== JSON.stringify(p.lineItems);
    if (changed) updates.push({ ...p, ...redone });
  }

  if (blocked.length > 0) {
    return {
      ok: false,
      reason:
        `${blocked.join(', ')} already ${blocked.length === 1 ? 'has' : 'have'} a payment or a split bill on ` +
        `${blocked.length === 1 ? 'it' : 'them'}, and would fall outside the new dates. Void or move those first.`,
    };
  }

  return { ok: true, tenancy: { moveInDate: newMoveIn, rentRevisions, charges }, deletes, updates };
}
