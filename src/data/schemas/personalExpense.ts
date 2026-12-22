import { z, type ZodType } from 'zod';
import { type ExactOptional, zCalendarDate, zPaise, zPersonalExpenseId, zTimestamp, zUserId } from './primitives';

export const personalExpenseCategorySchema = z.enum([
  'food',
  'transport',
  'utilities',
  'shopping',
  'entertainment',
  'repairs',
  'other',
]);
export type PersonalExpenseCategory = z.infer<typeof personalExpenseCategorySchema>;

/** Stable display order for the category filter/picker — not alphabetical,
 *  most-common-first, same convention as expense.ts's EXPENSE_CATEGORIES. */
export const PERSONAL_EXPENSE_CATEGORIES: readonly PersonalExpenseCategory[] = [
  'food',
  'transport',
  'utilities',
  'shopping',
  'entertainment',
  'repairs',
  'other',
];

export const PERSONAL_EXPENSE_CATEGORY_LABEL: Record<PersonalExpenseCategory, string> = {
  food: 'Food',
  transport: 'Transport',
  utilities: 'Utilities',
  shopping: 'Shopping',
  entertainment: 'Entertainment',
  repairs: 'Repairs',
  other: 'Other',
};

const rawPersonalExpenseDocSchema = z.object({
  id: zPersonalExpenseId,
  tenantUserId: zUserId,

  category: personalExpenseCategorySchema,
  amountPaise: zPaise,
  date: zCalendarDate,
  note: z.string().min(1).optional(),

  createdAt: zTimestamp,
});

/**
 * A tenant's own personal spending tracker — nothing to do with the
 * property or the owner. Deliberately NOT the same collection as
 * `expense.ts` (the owner's property costs), which is architecturally
 * owner-only (see its own doc comment and firestore.rules' dedicated
 * "no isTenantOf path" test) — blurring that line here would undermine a
 * boundary drawn on purpose. No `ownerId` field exists; see
 * firestore.rules — there is no owner-read path on this collection at all.
 */
export type PersonalExpenseDoc = ExactOptional<z.infer<typeof rawPersonalExpenseDocSchema>>;

export const personalExpenseDocSchema = rawPersonalExpenseDocSchema as unknown as ZodType<PersonalExpenseDoc>;
