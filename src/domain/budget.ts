import { addMonthsToKey, toPeriodKey, type CalendarDate, type PeriodKey } from './dates';
import { paise, type Paise } from './money';

/**
 * A tenant's monthly spending budget, kept as a history so that changing it
 * never rewrites how past months are judged — same idea as a tenancy's
 * rentRevisions. Each revision applies from its month on; an amount of zero
 * means "no budget" from that month.
 */
export interface BudgetRevision {
  fromKey: PeriodKey;
  amountPaise: Paise;
}

/** The budget in force for a month, or undefined when there is none. */
export function budgetFor(revisions: readonly BudgetRevision[], key: PeriodKey): Paise | undefined {
  let current: BudgetRevision | undefined;
  for (const r of revisions) {
    if (r.fromKey <= key && (!current || r.fromKey > current.fromKey)) current = r;
  }
  return current && current.amountPaise > 0 ? current.amountPaise : undefined;
}

/** Sets the budget from `fromKey` on: replaces a revision for that same
 *  month and drops any later ones, so the new amount holds going forward. */
export function withBudget(
  revisions: readonly BudgetRevision[],
  fromKey: PeriodKey,
  amountPaise: Paise,
): BudgetRevision[] {
  return [...revisions.filter(r => r.fromKey < fromKey), { fromKey, amountPaise }].sort((a, b) =>
    a.fromKey < b.fromKey ? -1 : 1,
  );
}

/** Total spent per month. */
export function spendByMonth(expenses: readonly { date: CalendarDate; amountPaise: Paise }[]): Map<PeriodKey, Paise> {
  const out = new Map<PeriodKey, Paise>();
  for (const e of expenses) {
    const key = toPeriodKey(e.date);
    out.set(key, paise((out.get(key) ?? 0) + e.amountPaise));
  }
  return out;
}

/**
 * Finished months in a row, counting back from last month, that stayed
 * within the budget then in force. The current month doesn't count until it
 * ends. A month with no budget ends the streak.
 */
export function underBudgetStreak(
  revisions: readonly BudgetRevision[],
  spent: ReadonlyMap<PeriodKey, Paise>,
  currentKey: PeriodKey,
): number {
  let streak = 0;
  // Bounded: a budget can't predate its earliest revision.
  const earliest = revisions.reduce<PeriodKey | undefined>((min, r) => (!min || r.fromKey < min ? r.fromKey : min), undefined);
  if (!earliest) return 0;
  for (let key = addMonthsToKey(currentKey, -1); key >= earliest; key = addMonthsToKey(key, -1)) {
    const budget = budgetFor(revisions, key);
    if (budget === undefined || (spent.get(key) ?? 0) > budget) break;
    streak++;
  }
  return streak;
}
