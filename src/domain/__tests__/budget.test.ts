import { calendarDate as d, periodKey as k } from '../dates';
import { paise } from '../money';
import { budgetFor, spendByMonth, underBudgetStreak, withBudget, type BudgetRevision } from '../budget';

const rev = (fromKey: string, amount: number): BudgetRevision => ({ fromKey: k(fromKey), amountPaise: paise(amount) });

describe('budgetFor', () => {
  const revisions = [rev('2026-03', 1_000_000), rev('2026-06', 1_500_000), rev('2026-09', 0)];

  it('is undefined before the first revision', () => {
    expect(budgetFor(revisions, k('2026-02'))).toBeUndefined();
  });
  it('uses the latest revision in force', () => {
    expect(budgetFor(revisions, k('2026-05'))).toBe(1_000_000);
    expect(budgetFor(revisions, k('2026-06'))).toBe(1_500_000);
  });
  it('treats zero as no budget', () => {
    expect(budgetFor(revisions, k('2026-10'))).toBeUndefined();
  });
});

describe('withBudget', () => {
  it('replaces the same month and drops later revisions, keeping the past', () => {
    const next = withBudget([rev('2026-03', 1_000_000), rev('2026-06', 1_500_000)], k('2026-06'), paise(2_000_000));
    expect(next).toEqual([rev('2026-03', 1_000_000), rev('2026-06', 2_000_000)]);
  });
});

describe('spendByMonth', () => {
  it('totals expenses per calendar month', () => {
    const m = spendByMonth([
      { date: d('2026-03-01'), amountPaise: paise(100) },
      { date: d('2026-03-31'), amountPaise: paise(50) },
      { date: d('2026-04-01'), amountPaise: paise(7) },
    ]);
    expect(m.get(k('2026-03'))).toBe(150);
    expect(m.get(k('2026-04'))).toBe(7);
  });
});

describe('underBudgetStreak', () => {
  const revisions = [rev('2026-01', 1_000_000)];

  it('counts finished months within budget, not the current month', () => {
    const spent = new Map([
      [k('2026-01'), paise(1_200_000)], // over
      [k('2026-02'), paise(900_000)],
      [k('2026-03'), paise(1_000_000)], // exactly on budget counts
      [k('2026-04'), paise(5_000_000)], // current month, ignored
    ]);
    expect(underBudgetStreak(revisions, spent, k('2026-04'))).toBe(2);
  });

  it('judges each month against the budget in force then', () => {
    const spent = new Map([[k('2026-02'), paise(1_200_000)]]);
    // Raised to ₹15,000 in March: February was still over its ₹10,000 budget.
    expect(underBudgetStreak([...revisions, rev('2026-03', 1_500_000)], spent, k('2026-03'))).toBe(0);
  });

  it('stops at the month before the first budget', () => {
    expect(underBudgetStreak([rev('2026-03', 1_000_000)], new Map(), k('2026-06'))).toBe(3);
  });

  it('is zero with no budget', () => {
    expect(underBudgetStreak([], new Map(), k('2026-06'))).toBe(0);
  });
});
