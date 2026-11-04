import type { FunctionsErrorCode } from 'firebase-functions/v2/https';

/**
 * The decision tree behind "can this caller redeem this code", kept pure
 * and Firestore-free — same reasoning as claimTenantInvite's own logic
 * file. The handler in `../redeemLinkCode.ts` has already looked the
 * tenancy up by its `linkCode` field, so by construction whatever it
 * passes in here (if anything) is the one matching tenancy — there's
 * nothing left to re-check about the code itself, only whether redeeming
 * it is still valid.
 *
 * Deliberately does not reject an already-claimed tenancy — createLinkCode
 * can mint a fresh code for one too (a re-link, e.g. the tenant lost their
 * anonymous account), and a stale code can never reach here regardless
 * since redeeming one always clears it (../redeemLinkCode.ts).
 */

export interface RedeemLinkCodeInput {
  now: Date;
  /**
   * ownerIds of the caller's OTHER currently-active tenancies — same
   * "one active owner at a time" rule claimTenantInvite enforces. Omit or
   * pass `[]` when there's nothing to check against.
   */
  existingActiveOwnerIds?: readonly string[];
}

export interface TenancySnapshotForRedeem {
  ownerId: string;
  status: string;
  tenantUserId: string | null;
  linkCodeExpiresAt: Date | null;
}

export interface RedeemLinkCodeError {
  code: FunctionsErrorCode;
  message: string;
}

export type RedeemLinkCodeDecision = { ok: true } | { ok: false; error: RedeemLinkCodeError };

export function evaluateRedeemLinkCode(
  input: RedeemLinkCodeInput,
  tenancy: TenancySnapshotForRedeem | null,
): RedeemLinkCodeDecision {
  if (!tenancy) {
    return { ok: false, error: { code: 'not-found', message: "That code doesn't match any tenancy. Check it and try again." } };
  }

  if (tenancy.status !== 'active') {
    return { ok: false, error: { code: 'failed-precondition', message: 'This tenancy is no longer active.' } };
  }

  if (!tenancy.linkCodeExpiresAt || tenancy.linkCodeExpiresAt < input.now) {
    return { ok: false, error: { code: 'failed-precondition', message: 'This code has expired. Ask your owner for a new one.' } };
  }

  // One active owner at a time (same rule claimTenantInvite enforces): an
  // ended tenancy never appears in existingActiveOwnerIds (the handler only
  // queries status == 'active'), so a past owner never blocks a new one.
  const conflictingOwner = (input.existingActiveOwnerIds ?? []).find(ownerId => ownerId !== tenancy.ownerId);
  if (conflictingOwner !== undefined) {
    return {
      ok: false,
      error: {
        code: 'failed-precondition',
        message: 'You already have an active tenancy with a different owner. Ask that owner to end it before claiming a new one.',
      },
    };
  }

  return { ok: true };
}
