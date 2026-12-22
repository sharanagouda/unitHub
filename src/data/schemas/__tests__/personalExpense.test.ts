import { personalExpenseDocSchema } from '../personalExpense';

const fakeTimestamp = (d: string) => ({ toDate: () => new Date(d) });

function rawPersonalExpense(over: Record<string, unknown> = {}) {
  return {
    id: 'pe1',
    tenantUserId: 'tenant1',
    category: 'food',
    amountPaise: 450_00,
    date: '2026-08-12',
    createdAt: fakeTimestamp('2026-08-12'),
    ...over,
  };
}

describe('personalExpenseDocSchema', () => {
  it('parses a well-formed expense with no note', () => {
    const parsed = personalExpenseDocSchema.parse(rawPersonalExpense());
    expect(parsed.amountPaise).toBe(450_00);
    expect(parsed).not.toHaveProperty('note');
  });

  it('parses a note when present', () => {
    const parsed = personalExpenseDocSchema.parse(rawPersonalExpense({ note: 'Groceries' }));
    expect(parsed.note).toBe('Groceries');
  });

  it('accepts every personal expense category', () => {
    for (const category of ['food', 'transport', 'utilities', 'shopping', 'entertainment', 'other']) {
      expect(() => personalExpenseDocSchema.parse(rawPersonalExpense({ category }))).not.toThrow();
    }
  });

  it('rejects an unknown category', () => {
    expect(() => personalExpenseDocSchema.parse(rawPersonalExpense({ category: 'groceries' }))).toThrow();
  });

  it('rejects a non-integer amount', () => {
    expect(() => personalExpenseDocSchema.parse(rawPersonalExpense({ amountPaise: 450.5 }))).toThrow();
  });

  it('rejects a missing createdAt', () => {
    const raw = rawPersonalExpense();
    delete (raw as Record<string, unknown>).createdAt;
    expect(() => personalExpenseDocSchema.parse(raw)).toThrow();
  });

  it('has no ownerId or accessExpiresAt field — personal expenses are never owner-visible', () => {
    const parsed = personalExpenseDocSchema.parse(rawPersonalExpense());
    expect(parsed).not.toHaveProperty('ownerId');
    expect(parsed).not.toHaveProperty('accessExpiresAt');
  });
});
