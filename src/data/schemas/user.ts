import { z, type ZodType } from 'zod';
import { zPaise, zPeriodKey, zTimestamp, zUserId, type ExactOptional } from './primitives';

/**
 * `roles` is server-controlled (see firestore.rules: a client update that
 * touches `roles` is rejected outright). It only ever changes through a
 * callable, never through this schema being used to build a client write.
 */
export const roleSchema = z.enum(['owner', 'tenant']);
export type Role = z.infer<typeof roleSchema>;

const rawUserDocSchema = z.object({
  id: zUserId,
  roles: z.array(roleSchema),
  // Optional: anonymous sign-in (see useAuthBootstrap.ts) has no verified
  // phone number to record anymore. Still written by the dormant
  // claimTenantInvite path if phone verification is ever reactivated.
  phone: z.string().min(1).optional(),
  name: z.string().min(1).optional(),

  // Owner-account recovery (functions/src/setRecoveryCredential.ts /
  // recoverAccount.ts) — never written by the client directly, same
  // server-controlled reasoning as `roles` above. A tenant-only account
  // never has these.
  recoveryPhone: z.string().min(1).optional(),
  recoveryPinHash: z.string().optional(),
  recoveryPinSalt: z.string().optional(),
  recoveryAttempts: z.number().int().optional(),
  recoveryLockedUntil: zTimestamp.nullable().optional(),

  // Optional, same predates-the-field convention as every other field
  // here — undefined resolves to IST (+330), this app's original and
  // still-default timezone (@domain/dates' IST_OFFSET_MS). Account-wide,
  // not per-property: RentListScreen/OwnerHomeScreen already aggregate
  // "this month" across every one of an owner's properties with a single
  // todayIST() call, which a per-property timezone would break. Not yet
  // read anywhere — @domain/dates still hardcodes IST_OFFSET_MS; wiring
  // this field through todayIST()'s call sites is tracked separately.
  timezoneOffsetMinutes: z.number().int().optional(),

  // Set by lib/selfDeleteAccount.ts as its first step — firestore.rules
  // only lets an owner hard-delete their own docs once this is true
  // (docs/DECISIONS.md #17). Never set anywhere else.
  deletionRequested: z.boolean().optional(),

  // Free-plan owners' sign-in email (lib/emailAccount.ts), mirrored here
  // for display — the Auth user is the source of truth for signing in.
  email: z.string().optional(),

  // When this owner collects rent — after the month (arrears, the default
  // when unset) or at its start (advance). See @domain/rent/collection and
  // docs/DECISIONS.md #18. Owner-editable from More → Settings.
  rentCollection: z.enum(['advance', 'arrears']).optional(),

  // Owner's PAN, printed on rent receipts (tenants claiming HRA need it).
  // Optional; an empty string means "cleared" — treat it the same as unset.
  pan: z.string().optional(),

  // Owner's UPI ID ("name@bank") for tenants' "Pay by UPI" button. Optional;
  // empty means cleared, same as `pan` (DECISIONS #30).
  upiId: z.string().optional(),

  // A tenant's monthly spending budget, as a history so past months keep
  // the budget they had (@domain/budget). Private like the rest of this
  // doc; set from the Expenses tab.
  budgetRevisions: z.array(z.object({ fromKey: zPeriodKey, amountPaise: zPaise })).optional(),
});

// See ExactOptional's doc comment: retypes the schema's output without
// changing its runtime behaviour, so `.parse()` returns UserDoc directly.
export type UserDoc = ExactOptional<z.infer<typeof rawUserDocSchema>>;
export const userDocSchema = rawUserDocSchema as unknown as ZodType<UserDoc>;
