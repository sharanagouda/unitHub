import { repairActionForTenant, type RepairForDeletion } from './deleteAccount';

const base: RepairForDeletion = { ownerId: 'owner1', tenantUserId: 'tenant1', reportedByUid: 'tenant1', expenseId: null };

describe('repairActionForTenant', () => {
  it('deletes an issue the tenant reported when the owner has booked no cost against it', () => {
    expect(repairActionForTenant('tenant1', base)).toBe('delete');
  });

  it('only unlinks an issue the tenant reported once the owner has booked an expense on it', () => {
    expect(repairActionForTenant('tenant1', { ...base, expenseId: 'exp1' })).toBe('unlink');
  });

  it('unlinks a repair the owner reported on the tenant\'s tenancy', () => {
    expect(repairActionForTenant('tenant1', { ...base, reportedByUid: 'owner1' })).toBe('unlink');
  });

  it('keeps a repair the tenant reported but is no longer linked to, if it has an expense', () => {
    expect(repairActionForTenant('tenant1', { ...base, tenantUserId: null, expenseId: 'exp1' })).toBe('keep');
  });

  it('never touches a repair owned by the deleting user (handled as owner data)', () => {
    expect(repairActionForTenant('owner1', { ...base, ownerId: 'owner1' })).toBe('keep');
  });

  it('keeps an unrelated repair', () => {
    expect(repairActionForTenant('someoneElse', base)).toBe('keep');
  });
});
