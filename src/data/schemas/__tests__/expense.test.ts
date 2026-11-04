import { expenseDocSchema } from '../expense';

const fakeTimestamp = (d: string) => ({ toDate: () => new Date(d) });

function rawExpense(over: Record<string, unknown> = {}) {
  return {
    id: 'e1',
    ownerId: 'owner1',
    category: 'repairs',
    amountPaise: 450_00,
    date: '2026-08-12',
    createdAt: fakeTimestamp('2026-08-12'),
    ...over,
  };
}

describe('expenseDocSchema', () => {
  it('parses a well-formed expense with no note', () => {
    const parsed = expenseDocSchema.parse(rawExpense());
    expect(parsed.amountPaise).toBe(450_00);
    expect(parsed).not.toHaveProperty('note');
  });

  it('parses a note when present', () => {
    const parsed = expenseDocSchema.parse(rawExpense({ note: 'Bathroom tap leak' }));
    expect(parsed.note).toBe('Bathroom tap leak');
  });

  it('accepts every expense category', () => {
    for (const category of ['repairs', 'utilities', 'maintenance', 'supplies', 'taxes', 'other']) {
      expect(() => expenseDocSchema.parse(rawExpense({ category }))).not.toThrow();
    }
  });

  it('rejects an unknown category', () => {
    expect(() => expenseDocSchema.parse(rawExpense({ category: 'rent' }))).toThrow();
  });

  it('rejects a non-integer amount', () => {
    expect(() => expenseDocSchema.parse(rawExpense({ amountPaise: 450.5 }))).toThrow();
  });

  it('rejects a missing createdAt', () => {
    const raw = rawExpense();
    delete (raw as Record<string, unknown>).createdAt;
    expect(() => expenseDocSchema.parse(raw)).toThrow();
  });

  it('has no tenantUserId or accessExpiresAt field — expenses are never tenant-visible', () => {
    const parsed = expenseDocSchema.parse(rawExpense());
    expect(parsed).not.toHaveProperty('tenantUserId');
    expect(parsed).not.toHaveProperty('accessExpiresAt');
  });
});
