/**
 * Pure decisions behind deleteAccount.ts — what happens to each kind of
 * document when a user deletes their account (Apple guideline 5.1.1(v)):
 *
 *  - As an OWNER: everything they own is deleted outright — every root
 *    collection that carries `ownerId`. Their tenants lose that rent
 *    history in the app; that's the product decision, not an oversight.
 *  - As a TENANT: their own personal data (personal expenses, issues they
 *    reported) is deleted, and they're unlinked (`tenantUserId: null`) from
 *    the owner's records, which stay — those are the owner's books.
 *
 * A user can be both; owner deletion runs first, so tenant unlinking only
 * touches other owners' documents.
 */

/** Root collections whose docs carry `ownerId` and are deleted outright
 *  for an owner. `properties` is deleted recursively (its `summaries`
 *  subcollection goes with it). */
export const OWNER_COLLECTIONS = [
  'properties',
  'floors',
  'units',
  'meters',
  'meterReadings',
  'tenancies',
  'rentPeriods',
  'rentPayments',
  'auditEvents',
  'expenses',
  'repairs',
  'listings',
  'tenancyDocumentFiles',
  'tenancyDocuments',
  'notices',
] as const;

/** Root collections where a tenant is linked by `tenantUserId` on someone
 *  else's record — unlinked, never deleted. `repairs` is handled
 *  separately by `repairActionForTenant`. */
export const TENANT_UNLINK_COLLECTIONS = ['tenancies', 'rentPeriods', 'rentPayments'] as const;

export interface RepairForDeletion {
  ownerId: string;
  tenantUserId: string | null;
  reportedByUid: string;
  expenseId: string | null;
}

export type RepairAction = 'delete' | 'unlink' | 'keep';

/**
 * For a repair NOT owned by `uid` (owned ones are already gone via
 * OWNER_COLLECTIONS). An issue the tenant reported is theirs to delete —
 * unless the owner has already booked a cost against it (`expenseId`), in
 * which case deleting it would leave the owner's expense pointing at
 * nothing, so it's only unlinked like the rest of the owner's books.
 */
export function repairActionForTenant(uid: string, repair: RepairForDeletion): RepairAction {
  if (repair.ownerId === uid) return 'keep';
  if (repair.reportedByUid === uid && repair.expenseId === null) return 'delete';
  if (repair.tenantUserId === uid) return 'unlink';
  return 'keep';
}
