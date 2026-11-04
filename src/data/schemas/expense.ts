import { z, type ZodType } from 'zod';
import { type ExactOptional, zCalendarDate, zExpenseId, zPaise, zTimestamp, zUserId } from './primitives';

export const expenseCategorySchema = z.enum(['repairs', 'utilities', 'maintenance', 'supplies', 'taxes', 'other']);
export type ExpenseCategory = z.infer<typeof expenseCategorySchema>;

/** Stable display order for the category filter/picker — not alphabetical,
 *  most-common-first. */
export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'repairs',
  'utilities',
  'maintenance',
  'supplies',
  'taxes',
  'other',
];

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  repairs: 'Repairs',
  utilities: 'Utilities',
  maintenance: 'Maintenance',
  supplies: 'Supplies',
  taxes: 'Taxes',
  other: 'Other',
};

const rawExpenseDocSchema = z.object({
  id: zExpenseId,
  ownerId: zUserId,

  category: expenseCategorySchema,
  amountPaise: zPaise,
  date: zCalendarDate,
  note: z.string().min(1).optional(),

  createdAt: zTimestamp,
});

/**
 * The Firestore shape of an owner's own expense (repairs, utility bills,
 * maintenance) — never tenant-visible, unlike every other child collection
 * in this app, so there's no `tenantUserId`/`accessExpiresAt` denormalized
 * here (see firestore.rules — `expenses` has no tenant-read path at all).
 * Immutable from the client once created, same precedent as `payment.ts`.
 *
 * Not the same mechanism as `RentPeriod.lineItems[]` (docs/DECISIONS.md
 * #13's "non-rent charges"): `lineItems[]` is money the *tenant* owes on
 * top of rent; this is the owner's own out-of-pocket cost, opposite
 * direction of money flow, and it never touches a tenancy's ledger.
 */
export type ExpenseDoc = ExactOptional<z.infer<typeof rawExpenseDocSchema>>;

// See ExactOptional's doc comment: retypes the schema's output without
// changing its runtime behaviour, so `.parse()` returns ExpenseDoc directly.
export const expenseDocSchema = rawExpenseDocSchema as unknown as ZodType<ExpenseDoc>;
