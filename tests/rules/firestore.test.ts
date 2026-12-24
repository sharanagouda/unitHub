import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, deleteDoc, where, writeBatch } from 'firebase/firestore';

let env: RulesTestEnvironment;

const OWNER_A = 'ownerA';
const OWNER_B = 'ownerB';
const TENANT = 'tenantU';
const TENANT_PHONE = '+919876543210';

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-unithub',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(async () => env?.cleanup());
beforeEach(async () => env.clearFirestore());

/** Seed as admin, bypassing rules. */
async function seed() {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'tenancies/t1'), {
      ownerId: OWNER_A,
      tenantUserId: null,
      tenantPhone: TENANT_PHONE,
      status: 'active',
      tenantName: 'Rahul',
    });
    await setDoc(doc(db, 'tenancies/t2'), {
      ownerId: OWNER_B,
      tenantUserId: null,
      tenantPhone: '+910000000000',
      status: 'active',
      tenantName: 'Someone Else',
    });
    await setDoc(doc(db, 'rentPayments/p1'), {
      ownerId: OWNER_A,
      tenancyId: 't1',
      tenantUserId: TENANT,
      amountPaise: 1800000,
    });
    await setDoc(doc(db, 'listings/l1'), { ownerId: OWNER_A, unitId: 'l1', reportedBy: [] });
    await setDoc(doc(db, 'expenses/e1'), {
      ownerId: OWNER_A,
      category: 'repairs',
      amountPaise: 45000,
      date: '2026-08-12',
    });
  });
}

const asOwnerA = () => env.authenticatedContext(OWNER_A).firestore();
const asOwnerB = () => env.authenticatedContext(OWNER_B).firestore();
const asTenant = (phone = TENANT_PHONE) =>
  env.authenticatedContext(TENANT, { phone_number: phone }).firestore();
const asPublic = () => env.unauthenticatedContext().firestore();

describe('owner isolation', () => {
  beforeEach(seed);

  it('owner reads their own tenancy', async () => {
    await assertSucceeds(getDoc(doc(asOwnerA(), 'tenancies/t1')));
  });

  it("owner cannot read another owner's tenancy", async () => {
    await assertFails(getDoc(doc(asOwnerB(), 'tenancies/t1')));
  });

  it("owner cannot write into another owner's tenancy", async () => {
    await assertFails(updateDoc(doc(asOwnerB(), 'tenancies/t1'), { tenantName: 'hijack' }));
  });
});

// The endTenancy Cloud Function (functions/src/endTenancy.ts) relies on
// this precondition already holding — these are the client-side half of
// that guarantee: the owner's own tenancy update rule was never specific to
// status/moveOutDate/accessExpiresAt, so no rules change was needed for the
// move-out feature itself. tenantUserId is the one field it still can't
// touch, same as before.
describe('ending a tenancy — owner can set status/moveOutDate/accessExpiresAt directly', () => {
  beforeEach(seed);

  it('owner can end their own tenancy in one update', async () => {
    await assertSucceeds(
      updateDoc(doc(asOwnerA(), 'tenancies/t1'), {
        status: 'ended',
        moveOutDate: '2026-10-15',
        accessExpiresAt: new Date('2027-10-15'),
      }),
    );
  });

  it('a different owner cannot end a tenancy that is not theirs', async () => {
    await assertFails(
      updateDoc(doc(asOwnerB(), 'tenancies/t1'), {
        status: 'ended',
        moveOutDate: '2026-10-15',
        accessExpiresAt: new Date('2027-10-15'),
      }),
    );
  });

  it('cannot smuggle a tenantUserId change in alongside ending the tenancy', async () => {
    await assertFails(
      updateDoc(doc(asOwnerA(), 'tenancies/t1'), {
        status: 'ended',
        moveOutDate: '2026-10-15',
        accessExpiresAt: new Date('2027-10-15'),
        tenantUserId: 'someone-else',
      }),
    );
  });
});

describe('payment immutability (Rules 3 & 5)', () => {
  beforeEach(seed);

  it('owner may create a payment', async () => {
    await assertSucceeds(
      setDoc(doc(asOwnerA(), 'rentPayments/p2'), {
        ownerId: OWNER_A, tenancyId: 't1', amountPaise: 1000000,
      }),
    );
  });

  it('nobody may edit a recorded payment', async () => {
    await assertFails(updateDoc(doc(asOwnerA(), 'rentPayments/p1'), { amountPaise: 1 }));
  });

  it('nobody may delete a recorded payment', async () => {
    await assertFails(deleteDoc(doc(asOwnerA(), 'rentPayments/p1')));
  });

  // Free-plan voiding / move-out (DECISIONS #21)
  const VOID = { voided: true, voidReason: 'Entered twice', voidedBy: OWNER_A, voidedAt: serverTimestamp() };

  it('the owner may void their payment once, with a reason', async () => {
    await assertSucceeds(updateDoc(doc(asOwnerA(), 'rentPayments/p1'), VOID));
    await assertFails(updateDoc(doc(asOwnerA(), 'rentPayments/p1'), { ...VOID, voidReason: 'again' }));
  });

  it('voiding cannot change the amount, skip the reason, or name someone else', async () => {
    await assertFails(updateDoc(doc(asOwnerA(), 'rentPayments/p1'), { ...VOID, amountPaise: 1 }));
    await assertFails(updateDoc(doc(asOwnerA(), 'rentPayments/p1'), { ...VOID, voidReason: '' }));
    await assertFails(updateDoc(doc(asOwnerA(), 'rentPayments/p1'), { ...VOID, voidedBy: OWNER_B }));
  });

  it('another owner or the tenant cannot void it', async () => {
    await assertFails(updateDoc(doc(asOwnerB(), 'rentPayments/p1'), { ...VOID, voidedBy: OWNER_B }));
    await assertFails(updateDoc(doc(asTenant(), 'rentPayments/p1'), { ...VOID, voidedBy: TENANT }));
  });

  it('the owner may stamp accessExpiresAt (move-out) and nothing else with it', async () => {
    await assertSucceeds(updateDoc(doc(asOwnerA(), 'rentPayments/p1'), { accessExpiresAt: new Date('2027-12-31') }));
    await assertFails(updateDoc(doc(asOwnerA(), 'rentPayments/p1'), { accessExpiresAt: new Date('2028-01-01'), amountPaise: 1 }));
  });
});

describe('rent period ownership', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'rentPeriods/x_2026-01'), { ownerId: OWNER_A, tenancyId: 't1', key: '2026-01' });
    });
  });

  it('the owner may update their period', async () => {
    await assertSucceeds(updateDoc(doc(asOwnerA(), 'rentPeriods/x_2026-01'), { accessExpiresAt: new Date('2027-01-01') }));
  });

  it("another owner cannot take it over by rewriting ownerId", async () => {
    await assertFails(updateDoc(doc(asOwnerB(), 'rentPeriods/x_2026-01'), { ownerId: OWNER_B }));
  });
});

describe('agreed charges on a tenancy (@data/saveCharges)', () => {
  beforeEach(seed);

  it('the owner saves charges on their tenancy and its months in one batch', async () => {
    const db = asOwnerA();
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'rentPeriods/t1_2026-11'), {
        ownerId: OWNER_A, tenancyId: 't1', key: '2026-11', rentPaise: 1800000, lineItems: [], expectedPaise: 1800000,
      });
    });
    const batch = writeBatch(db);
    batch.update(doc(db, 'tenancies/t1'), {
      charges: [{ id: 'm', label: 'Maintenance', amountPaise: 50000, fromKey: '2026-11' }],
    });
    batch.update(doc(db, 'rentPeriods/t1_2026-11'), {
      lineItems: [{ label: 'Maintenance', amountPaise: 50000, chargeId: 'm' }], expectedPaise: 1850000,
    });
    await assertSucceeds(batch.commit());
  });

  it('the tenant cannot change their own charges', async () => {
    await assertFails(updateDoc(doc(asTenant(), 'tenancies/t1'), { charges: [] }));
  });
});

describe('Find a home listings (@data/vacancyListings)', () => {
  const listing = (over: Record<string, unknown> = {}) => ({
    ownerId: OWNER_A, unitId: 'u1', propertyId: 'p1', title: '2 BHK', locality: 'Jayanagar', city: 'Bengaluru',
    cityKey: 'bengaluru', addressLine: '', floorLabel: 'First', rentPaise: 1800000, depositPaise: 5400000,
    availableFrom: '2027-01-01', furnishing: 'semi', preferred: 'family', note: '', contactName: 'Asha',
    contactPhone: '+91 98765 43210', listedOn: '2026-12-23', expiresOn: '2027-01-22', reportedBy: [],
    ...over,
  });
  const as = (who: string) => env.authenticatedContext(who).firestore();
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'units/u1'), { ownerId: OWNER_A });
      await setDoc(doc(ctx.firestore(), 'units/u2'), { ownerId: OWNER_B });
    });
  });
  const seedListing = (over: Record<string, unknown> = {}) =>
    env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'listings/u1'), listing(over));
    });

  it('the owner lists their own unit', async () => {
    await assertSucceeds(setDoc(doc(asOwnerA(), 'listings/u1'), listing()));
  });

  it("nobody lists a unit that isn't theirs, under another id, already reported, or with extra fields", async () => {
    await assertFails(setDoc(doc(asOwnerA(), 'listings/u2'), listing({ unitId: 'u2' })));
    await assertFails(setDoc(doc(asOwnerA(), 'listings/u1'), listing({ unitId: 'u2' })));
    await assertFails(setDoc(doc(asOwnerA(), 'listings/u1'), listing({ reportedBy: ['x'] })));
    await assertFails(setDoc(doc(asOwnerA(), 'listings/u1'), listing({ tenantPhone: '+91…' })));
    await assertFails(setDoc(doc(asOwnerA(), 'listings/u1'), listing({ rentPaise: 0 })));
    await assertFails(setDoc(doc(asOwnerA(), 'listings/u1'), listing({ note: 'x'.repeat(301) })));
  });

  it('a map pin is optional and must be a Google Maps link', async () => {
    await assertSucceeds(setDoc(doc(asOwnerA(), 'listings/u1'), listing({ mapUrl: 'https://maps.app.goo.gl/AbC123' })));
    await assertSucceeds(setDoc(doc(asOwnerA(), 'listings/u1'), listing({ mapUrl: '' })));
    await assertFails(setDoc(doc(asOwnerA(), 'listings/u1'), listing({ mapUrl: 'https://evil.com/maps' })));
  });

  it('the owner renews it but cannot clear reports', async () => {
    await seedListing({ reportedBy: ['s1'] });
    await assertSucceeds(setDoc(doc(asOwnerA(), 'listings/u1'), listing({ expiresOn: '2027-02-01', reportedBy: ['s1'] })));
    await assertFails(setDoc(doc(asOwnerA(), 'listings/u1'), listing({ reportedBy: [] })));
  });

  it('someone else reports it once, and can change nothing else', async () => {
    await seedListing();
    await assertSucceeds(updateDoc(doc(as('s1'), 'listings/u1'), { reportedBy: ['s1'] }));
    await assertFails(updateDoc(doc(as('s1'), 'listings/u1'), { reportedBy: ['s1', 's1'] }));
    await assertFails(updateDoc(doc(as('s2'), 'listings/u1'), { reportedBy: ['s2'] })); // drops s1
    await assertFails(updateDoc(doc(as('s2'), 'listings/u1'), { reportedBy: ['s1', 's2'], rentPaise: 1 }));
    await assertFails(updateDoc(doc(as('s2'), 'listings/u1'), { reportedBy: ['s1', 'someoneElse'] }));
  });

  it('only the owner removes it; removing one that does not exist is allowed (adding a tenant)', async () => {
    await seedListing();
    await assertFails(deleteDoc(doc(as('s1'), 'listings/u1')));
    await assertSucceeds(deleteDoc(doc(asOwnerA(), 'listings/u1')));
    await assertSucceeds(deleteDoc(doc(asOwnerA(), 'listings/u9')));
  });
});

describe('correcting a move-in date (@data/saveMoveIn)', () => {
  beforeEach(async () => {
    await seed();
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'rentPeriods/t1_2026-10'), {
        ownerId: OWNER_A, tenancyId: 't1', key: '2026-10', rentPaise: 1800000, lineItems: [], expectedPaise: 1800000,
      });
      await setDoc(doc(ctx.firestore(), 'rentPeriods/t1_2026-11'), {
        ownerId: OWNER_A, tenancyId: 't1', key: '2026-11', rentPaise: 1800000, lineItems: [], expectedPaise: 1800000,
      });
    });
  });

  it('the owner moves the date, removes a month outside it and redoes the first, in one batch', async () => {
    const db = asOwnerA();
    const batch = writeBatch(db);
    batch.update(doc(db, 'tenancies/t1'), {
      moveInDate: '2026-11-10', rentRevisions: [{ effectiveFrom: '2026-11-10', rentPaise: 1800000 }], charges: [],
    });
    batch.delete(doc(db, 'rentPeriods/t1_2026-10'));
    batch.update(doc(db, 'rentPeriods/t1_2026-11'), { from: '2026-11-10', rentPaise: 1260000, expectedPaise: 1260000 });
    await assertSucceeds(batch.commit());
  });

  it('the tenant cannot delete a month', async () => {
    await assertFails(deleteDoc(doc(asTenant(), 'rentPeriods/t1_2026-10')));
  });

  it("another owner cannot delete someone else's month", async () => {
    await assertFails(deleteDoc(doc(env.authenticatedContext(OWNER_B).firestore(), 'rentPeriods/t1_2026-10')));
  });
});

describe('splitting a bill across tenants (@data/saveExpense)', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'rentPeriods/t1_2026-11'), {
        ownerId: OWNER_A, tenancyId: 't1', key: '2026-11', rentPaise: 1800000, lineItems: [], expectedPaise: 1800000,
      });
    });
  });

  it('the owner writes the expense, adds a share to an existing period and creates a missing one, in one batch', async () => {
    const db = asOwnerA();
    const batch = writeBatch(db);
    batch.set(doc(db, 'expenses/split1'), {
      ownerId: OWNER_A, category: 'maintenance', amountPaise: 100000, date: '2026-12-10', note: 'Tanker cleaning',
      split: { monthKey: '2026-11', shares: [{ tenancyId: 't1', amountPaise: 50000 }, { tenancyId: 't2', amountPaise: 50000 }] },
    });
    batch.update(doc(db, 'rentPeriods/t1_2026-11'), {
      lineItems: [{ label: 'Tanker cleaning', amountPaise: 50000, expenseId: 'split1' }], expectedPaise: 1850000,
    });
    batch.set(doc(db, 'rentPeriods/t2_2026-11'), {
      ownerId: OWNER_A, tenancyId: 't2', tenantUserId: null, key: '2026-11', rentPaise: 1800000,
      lineItems: [{ label: 'Tanker cleaning', amountPaise: 50000, expenseId: 'split1' }], expectedPaise: 1850000,
    });
    await assertSucceeds(batch.commit());
  });

  it("another owner cannot add a charge to owner A's period", async () => {
    await assertFails(
      updateDoc(doc(asOwnerB(), 'rentPeriods/t1_2026-11'), {
        lineItems: [{ label: 'Tanker cleaning', amountPaise: 50000 }], expectedPaise: 1850000,
      }),
    );
  });
});

describe('expense immutability — owner-only, no tenant visibility', () => {
  beforeEach(seed);

  it('owner reads their own expense', async () => {
    await assertSucceeds(getDoc(doc(asOwnerA(), 'expenses/e1')));
  });

  it("another owner cannot read owner A's expense", async () => {
    await assertFails(getDoc(doc(asOwnerB(), 'expenses/e1')));
  });

  it('the tenant on the matching tenancy still cannot read an expense — expenses have no isTenantOf path', async () => {
    await assertFails(getDoc(doc(asTenant(), 'expenses/e1')));
  });

  it('owner may create an expense', async () => {
    await assertSucceeds(
      setDoc(doc(asOwnerA(), 'expenses/e2'), {
        ownerId: OWNER_A, category: 'utilities', amountPaise: 200000, date: '2026-09-01',
      }),
    );
  });

  it("a user cannot create an expense claiming a different owner", async () => {
    await assertFails(
      setDoc(doc(asOwnerB(), 'expenses/e3'), {
        ownerId: OWNER_A, category: 'utilities', amountPaise: 200000, date: '2026-09-01',
      }),
    );
  });

  it('nobody may edit a recorded expense', async () => {
    await assertFails(updateDoc(doc(asOwnerA(), 'expenses/e1'), { amountPaise: 1 }));
  });

  it('nobody may delete a recorded expense', async () => {
    await assertFails(deleteDoc(doc(asOwnerA(), 'expenses/e1')));
  });
});

describe('public exposure (Rule 8)', () => {
  beforeEach(seed);

  it('any signed-in user may read a listing; someone signed out may not', async () => {
    await assertSucceeds(getDoc(doc(env.authenticatedContext('stranger').firestore(), 'listings/l1')));
    await assertFails(getDoc(doc(asPublic(), 'listings/l1')));
  });

  it('the public cannot reach tenancies, payments or repairs', async () => {
    await assertFails(getDoc(doc(asPublic(), 'tenancies/t1')));
    await assertFails(getDoc(doc(asPublic(), 'rentPayments/p1')));
  });

  it('the public cannot reach expenses', async () => {
    await assertFails(getDoc(doc(asPublic(), 'expenses/e1')));
  });
});

describe('tenant invite claim (§59)', () => {
  beforeEach(seed);

  it('a tenant whose verified phone matches may claim the tenancy', async () => {
    await assertSucceeds(
      updateDoc(doc(asTenant(), 'tenancies/t1'), {
        tenantUserId: TENANT,
        claimedAt: new Date(),
      }),
    );
  });

  it('a tenant cannot claim a tenancy for a different phone number', async () => {
    await assertFails(
      updateDoc(doc(asTenant(), 'tenancies/t2'), {
        tenantUserId: TENANT,
        claimedAt: new Date(),
      }),
    );
  });

  it('a claim cannot smuggle in other field changes', async () => {
    await assertFails(
      updateDoc(doc(asTenant(), 'tenancies/t1'), {
        tenantUserId: TENANT,
        claimedAt: new Date(),
        rentRevisions: [{ rentPaise: 1 }],
      }),
    );
  });

  it('an already-claimed tenancy cannot be re-claimed', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await updateDoc(doc(ctx.firestore(), 'tenancies/t1'), { tenantUserId: 'someoneElse' });
    });
    await assertFails(
      updateDoc(doc(asTenant(), 'tenancies/t1'), { tenantUserId: TENANT, claimedAt: new Date() }),
    );
  });
});

describe('tenant access expiry (docs/tenant-claim.md HRA retention)', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const FUTURE = new Date(Date.now() + 30 * DAY_MS);
  const PAST = new Date(Date.now() - 30 * DAY_MS);

  async function seedExpiry() {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();

      // t-active: still living there, no expiry.
      await setDoc(doc(db, 'tenancies/t-active'), {
        ownerId: OWNER_A, tenantUserId: TENANT, tenantPhone: TENANT_PHONE,
        status: 'active', accessExpiresAt: null,
      });
      // t-ended-future: moved out, still inside the retention window.
      await setDoc(doc(db, 'tenancies/t-ended-future'), {
        ownerId: OWNER_A, tenantUserId: TENANT, tenantPhone: TENANT_PHONE,
        status: 'ended', accessExpiresAt: FUTURE,
      });
      // t-ended-past: moved out, retention window has lapsed.
      await setDoc(doc(db, 'tenancies/t-ended-past'), {
        ownerId: OWNER_A, tenantUserId: TENANT, tenantPhone: TENANT_PHONE,
        status: 'ended', accessExpiresAt: PAST,
      });

      for (const [tenancyId, accessExpiresAt] of [
        ['t-active', null],
        ['t-ended-future', FUTURE],
        ['t-ended-past', PAST],
      ] as const) {
        await setDoc(doc(db, `rentPeriods/${tenancyId}_p1`), {
          ownerId: OWNER_A, tenancyId, tenantUserId: TENANT, accessExpiresAt,
        });
        await setDoc(doc(db, `rentPayments/${tenancyId}_pay1`), {
          ownerId: OWNER_A, tenancyId, tenantUserId: TENANT, accessExpiresAt,
        });
      }
    });
  }

  beforeEach(seedExpiry);

  it('a tenant reads an active tenancy, its periods and its payments', async () => {
    await assertSucceeds(getDoc(doc(asTenant(), 'tenancies/t-active')));
    await assertSucceeds(getDoc(doc(asTenant(), 'rentPeriods/t-active_p1')));
    await assertSucceeds(getDoc(doc(asTenant(), 'rentPayments/t-active_pay1')));
  });

  it('a tenant still reads an ended tenancy inside the retention window', async () => {
    await assertSucceeds(getDoc(doc(asTenant(), 'tenancies/t-ended-future')));
    await assertSucceeds(getDoc(doc(asTenant(), 'rentPeriods/t-ended-future_p1')));
    await assertSucceeds(getDoc(doc(asTenant(), 'rentPayments/t-ended-future_pay1')));
  });

  it('a tenant loses read access once the retention window lapses', async () => {
    await assertFails(getDoc(doc(asTenant(), 'tenancies/t-ended-past')));
    await assertFails(getDoc(doc(asTenant(), 'rentPeriods/t-ended-past_p1')));
    await assertFails(getDoc(doc(asTenant(), 'rentPayments/t-ended-past_pay1')));
  });

  it("the owner's own access is never time-limited", async () => {
    await assertSucceeds(getDoc(doc(asOwnerA(), 'tenancies/t-ended-past')));
    await assertSucceeds(getDoc(doc(asOwnerA(), 'rentPeriods/t-ended-past_p1')));
    await assertSucceeds(getDoc(doc(asOwnerA(), 'rentPayments/t-ended-past_pay1')));
  });
});

describe('property / floor / unit / meter isolation', () => {
  async function seedPropertyGraph() {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'properties/pr1'), {
        ownerId: OWNER_A, name: 'Sunrise', addressLine: '12 MG Road', city: 'Bengaluru', status: 'active',
      });
      await setDoc(doc(db, 'floors/fl1'), {
        ownerId: OWNER_A, propertyId: 'pr1', label: 'Floor 1', status: 'active',
      });
      await setDoc(doc(db, 'units/u1'), {
        ownerId: OWNER_A, propertyId: 'pr1', floorId: 'fl1', label: 'Room 101',
        meterId: null, status: 'active',
      });
      await setDoc(doc(db, 'meters/m1'), {
        ownerId: OWNER_A, propertyId: 'pr1', rrNumber: 'RR-12345', status: 'active',
      });
    });
  }

  beforeEach(seedPropertyGraph);

  it.each([
    ['properties', 'pr1'], ['floors', 'fl1'], ['units', 'u1'], ['meters', 'm1'],
  ])('owner reads their own %s doc', async (col, id) => {
    await assertSucceeds(getDoc(doc(asOwnerA(), `${col}/${id}`)));
  });

  it.each([
    ['properties', 'pr1'], ['floors', 'fl1'], ['units', 'u1'], ['meters', 'm1'],
  ])("owner cannot read another owner's %s doc", async (col, id) => {
    await assertFails(getDoc(doc(asOwnerB(), `${col}/${id}`)));
  });

  it.each([
    ['properties', 'pr1'], ['floors', 'fl1'], ['units', 'u1'], ['meters', 'm1'],
  ])("owner cannot write into another owner's %s doc", async (col, id) => {
    await assertFails(updateDoc(doc(asOwnerB(), `${col}/${id}`), { status: 'archived' }));
  });

  it.each([
    ['properties', 'pr1'], ['floors', 'fl1'], ['units', 'u1'], ['meters', 'm1'],
  ])('nobody may hard-delete a %s doc — archive via status instead', async (col, id) => {
    await assertFails(deleteDoc(doc(asOwnerA(), `${col}/${id}`)));
  });

  it('owner can archive a unit by updating its status, not deleting it', async () => {
    await assertSucceeds(updateDoc(doc(asOwnerA(), 'units/u1'), { status: 'archived' }));
  });

  it('owner can create a floor, unit and meter under their own property', async () => {
    await assertSucceeds(setDoc(doc(asOwnerA(), 'floors/fl2'), {
      ownerId: OWNER_A, propertyId: 'pr1', label: 'Floor 2', status: 'active',
    }));
    await assertSucceeds(setDoc(doc(asOwnerA(), 'units/u2'), {
      ownerId: OWNER_A, propertyId: 'pr1', floorId: 'fl2', label: 'Room 201',
      meterId: null, status: 'active',
    }));
    await assertSucceeds(setDoc(doc(asOwnerA(), 'meters/m2'), {
      ownerId: OWNER_A, propertyId: 'pr1', rrNumber: 'RR-67890', status: 'active',
    }));
  });

  it('a user cannot create a doc claiming a different owner', async () => {
    await assertFails(setDoc(doc(asOwnerB(), 'floors/fl3'), {
      ownerId: OWNER_A, propertyId: 'pr1', label: 'Sneaky', status: 'active',
    }));
  });

  it('the public cannot reach properties, floors, units or meters', async () => {
    await assertFails(getDoc(doc(asPublic(), 'properties/pr1')));
    await assertFails(getDoc(doc(asPublic(), 'floors/fl1')));
    await assertFails(getDoc(doc(asPublic(), 'units/u1')));
    await assertFails(getDoc(doc(asPublic(), 'meters/m1')));
  });

  // Rules aren't filters: a *list* query is only allowed if the rules can
  // prove every possible result is readable, which means the query itself
  // must constrain the field the rule checks (ownerId) — not just a field
  // that happens to narrow the results to the same thing in practice (here,
  // propertyId/meterId). @data/refs's floorsByProperty/unitsByProperty/
  // unitsByMeter/metersByProperty all learned this the hard way; this is the
  // regression test for that class of bug, at the rules layer where it's
  // cheapest to catch.
  it('a query on propertyId alone is denied, even though every matching doc belongs to the caller', async () => {
    await assertFails(getDocs(query(collection(asOwnerA(), 'units'), where('propertyId', '==', 'pr1'))));
  });

  it('adding the ownerId filter the rule actually checks makes the same query succeed', async () => {
    const snap = await assertSucceeds(
      getDocs(
        query(collection(asOwnerA(), 'units'), where('propertyId', '==', 'pr1'), where('ownerId', '==', OWNER_A)),
      ),
    );
    expect(snap.size).toBe(1);
  });
});

describe('meter readings — owner-only (DECISIONS #25)', () => {
  const reading = (ownerId: string, extra: Record<string, unknown> = {}) => ({
    id: 'r1', ownerId, meterId: 'm1', date: '2026-12-01', reading: 1234.5, ratePaise: 800,
    createdAt: serverTimestamp(), ...extra,
  });

  it('the owner can record, read and delete a reading', async () => {
    await assertSucceeds(setDoc(doc(asOwnerA(), 'meterReadings/r1'), reading(OWNER_A)));
    await assertSucceeds(getDoc(doc(asOwnerA(), 'meterReadings/r1')));
    await assertSucceeds(deleteDoc(doc(asOwnerA(), 'meterReadings/r1')));
  });

  it("nobody else can write or read an owner's readings", async () => {
    await assertFails(setDoc(doc(asOwnerB(), 'meterReadings/r1'), reading(OWNER_A)));
    await setDoc(doc(asOwnerA(), 'meterReadings/r1'), reading(OWNER_A));
    await assertFails(getDoc(doc(asOwnerB(), 'meterReadings/r1')));
    await assertFails(getDoc(doc(asTenant(), 'meterReadings/r1')));
    await assertFails(getDoc(doc(asPublic(), 'meterReadings/r1')));
    await assertFails(deleteDoc(doc(asOwnerB(), 'meterReadings/r1')));
  });

  it('readings are never edited in place, and must be sane numbers', async () => {
    await setDoc(doc(asOwnerA(), 'meterReadings/r1'), reading(OWNER_A));
    await assertFails(updateDoc(doc(asOwnerA(), 'meterReadings/r1'), { reading: 2000 }));
    await assertFails(setDoc(doc(asOwnerA(), 'meterReadings/r2'), reading(OWNER_A, { reading: -1 })));
    await assertFails(setDoc(doc(asOwnerA(), 'meterReadings/r3'), reading(OWNER_A, { ratePaise: 8.5 })));
  });
});

describe('repairs', () => {
  const OTHER_TENANT = 'tenantOther';
  const asOtherTenant = () => env.authenticatedContext(OTHER_TENANT).firestore();
  const DAY_MS = 24 * 60 * 60 * 1000;

  async function seedRepairs() {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'repairs/r1'), {
        ownerId: OWNER_A, tenancyId: 't1', unitId: 'u1', tenantUserId: TENANT,
        accessExpiresAt: null, reportedByUid: TENANT, title: 'Leaking tap', photoUrls: [],
        status: 'open', reportedAt: new Date(), completedAt: null, completedBy: null, expenseId: null,
      });
      await setDoc(doc(db, 'repairs/r-completed'), {
        ownerId: OWNER_A, tenancyId: 't1', unitId: 'u1', tenantUserId: TENANT,
        accessExpiresAt: null, reportedByUid: TENANT, title: 'Already fixed', photoUrls: [],
        status: 'completed', reportedAt: new Date(), completedAt: new Date(), completedBy: 'owner', expenseId: null,
      });
      await setDoc(doc(db, 'repairs/r-expired'), {
        ownerId: OWNER_A, tenancyId: 't1', unitId: 'u1', tenantUserId: TENANT,
        accessExpiresAt: new Date(Date.now() - 30 * DAY_MS), reportedByUid: TENANT, title: 'Old issue', photoUrls: [],
        status: 'completed', reportedAt: new Date(), completedAt: new Date(), completedBy: 'owner', expenseId: null,
      });
    });
  }

  beforeEach(seedRepairs);

  it('owner reads their own repair', async () => {
    await assertSucceeds(getDoc(doc(asOwnerA(), 'repairs/r1')));
  });

  it("another owner cannot read owner A's repair", async () => {
    await assertFails(getDoc(doc(asOwnerB(), 'repairs/r1')));
  });

  it('the reporting tenant reads their own repair', async () => {
    await assertSucceeds(getDoc(doc(asTenant(), 'repairs/r1')));
  });

  it('a different tenant cannot read it', async () => {
    await assertFails(getDoc(doc(asOtherTenant(), 'repairs/r1')));
  });

  it('the public cannot reach repairs', async () => {
    await assertFails(getDoc(doc(asPublic(), 'repairs/r1')));
  });

  it('a tenant can create a repair reporting themselves', async () => {
    await assertSucceeds(
      setDoc(doc(asTenant(), 'repairs/r-new'), {
        ownerId: OWNER_A, tenancyId: 't1', unitId: 'u1', tenantUserId: TENANT,
        accessExpiresAt: null, reportedByUid: TENANT, title: 'New issue', photoUrls: [],
        status: 'open', reportedAt: new Date(), completedAt: null, completedBy: null, expenseId: null,
      }),
    );
  });

  it('a tenant cannot create a repair claiming a different reportedByUid', async () => {
    await assertFails(
      setDoc(doc(asTenant(), 'repairs/r-sneaky'), {
        ownerId: OWNER_A, tenancyId: 't1', unitId: 'u1', tenantUserId: TENANT,
        accessExpiresAt: null, reportedByUid: OTHER_TENANT, title: 'Sneaky', photoUrls: [],
        status: 'open', reportedAt: new Date(), completedAt: null, completedBy: null, expenseId: null,
      }),
    );
  });

  it('owner can mark a repair completed with an expenseId link', async () => {
    await assertSucceeds(
      updateDoc(doc(asOwnerA(), 'repairs/r1'), {
        status: 'completed', completedAt: new Date(), completedBy: 'owner', expenseId: 'exp1',
      }),
    );
  });

  it('the reporting tenant can mark their own open repair completed', async () => {
    await assertSucceeds(
      updateDoc(doc(asTenant(), 'repairs/r1'), {
        status: 'completed', completedAt: new Date(), completedBy: 'tenant',
      }),
    );
  });

  it('the tenant may record what they paid when completing, but not a fake or owner cost', async () => {
    await assertFails(
      updateDoc(doc(asTenant(), 'repairs/r1'), {
        status: 'completed', completedAt: new Date(), completedBy: 'tenant', tenantCostPaise: -100,
      }),
    );
    await assertFails(
      updateDoc(doc(asTenant(), 'repairs/r1'), {
        status: 'completed', completedAt: new Date(), completedBy: 'tenant', costPaise: 50000,
      }),
    );
    await assertSucceeds(
      updateDoc(doc(asTenant(), 'repairs/r1'), {
        status: 'completed', completedAt: new Date(), completedBy: 'tenant', tenantCostPaise: 50000,
      }),
    );
  });

  it('a tenant can log a repair they paid for in their own expenses', async () => {
    await assertSucceeds(
      setDoc(doc(asTenant(), 'personalExpenses/pe-r1'), {
        id: 'pe-r1', tenantUserId: TENANT, category: 'repairs', amountPaise: 50000, date: '2026-12-22', note: 'Tap leak', createdAt: new Date(),
      }),
    );
  });

  it('a different tenant cannot mark it completed', async () => {
    await assertFails(
      updateDoc(doc(asOtherTenant(), 'repairs/r1'), {
        status: 'completed', completedAt: new Date(), completedBy: 'tenant',
      }),
    );
  });

  it('a tenant completion cannot smuggle in expenseId or any other field', async () => {
    await assertFails(
      updateDoc(doc(asTenant(), 'repairs/r1'), {
        status: 'completed', completedAt: new Date(), completedBy: 'tenant', expenseId: 'sneaky',
      }),
    );
    await assertFails(
      updateDoc(doc(asTenant(), 'repairs/r1'), {
        status: 'completed', completedAt: new Date(), completedBy: 'tenant', title: 'hijacked',
      }),
    );
  });

  it('after closing, the tenant may add what they paid once — nothing else', async () => {
    await assertFails(updateDoc(doc(asTenant(), 'repairs/r-completed'), { tenantCostPaise: 30000, title: 'x' }));
    await assertFails(updateDoc(doc(asTenant(), 'repairs/r-completed'), { costPaise: 30000 }));
    await assertFails(updateDoc(doc(asOtherTenant(), 'repairs/r-completed'), { tenantCostPaise: 30000 }));
    await assertSucceeds(updateDoc(doc(asTenant(), 'repairs/r-completed'), { tenantCostPaise: 30000 }));
    await assertFails(updateDoc(doc(asTenant(), 'repairs/r-completed'), { tenantCostPaise: 40000 }));
  });

  it('a tenant cannot reopen an already-completed repair', async () => {
    await assertFails(
      updateDoc(doc(asTenant(), 'repairs/r-completed'), {
        status: 'open', completedAt: null, completedBy: null,
      }),
    );
  });

  it('nobody may hard-delete a repair', async () => {
    await assertFails(deleteDoc(doc(asOwnerA(), 'repairs/r1')));
  });

  it('a tenant past the retention window loses read access, same as tenancies', async () => {
    await assertFails(getDoc(doc(asTenant(), 'repairs/r-expired')));
  });
});

describe('personal expenses — tenant-owned, no owner visibility', () => {
  const OTHER_TENANT = 'tenantOther';
  const asOtherTenant = () => env.authenticatedContext(OTHER_TENANT).firestore();

  async function seedPersonalExpenses() {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'personalExpenses/pe1'), {
        tenantUserId: TENANT, category: 'food', amountPaise: 45000, date: '2026-08-12',
      });
    });
  }

  beforeEach(seedPersonalExpenses);

  it('the tenant reads their own personal expense', async () => {
    await assertSucceeds(getDoc(doc(asTenant(), 'personalExpenses/pe1')));
  });

  it('a different tenant cannot read it', async () => {
    await assertFails(getDoc(doc(asOtherTenant(), 'personalExpenses/pe1')));
  });

  it("the owner on the tenant's own tenancy still cannot read it — personal expenses have no owner-read path", async () => {
    await assertFails(getDoc(doc(asOwnerA(), 'personalExpenses/pe1')));
  });

  it('the public cannot reach personal expenses', async () => {
    await assertFails(getDoc(doc(asPublic(), 'personalExpenses/pe1')));
  });

  it('a tenant can create their own personal expense', async () => {
    await assertSucceeds(
      setDoc(doc(asTenant(), 'personalExpenses/pe2'), {
        tenantUserId: TENANT, category: 'transport', amountPaise: 20000, date: '2026-09-01',
      }),
    );
  });

  it('a tenant cannot create a personal expense claiming a different tenantUserId', async () => {
    await assertFails(
      setDoc(doc(asTenant(), 'personalExpenses/pe3'), {
        tenantUserId: OTHER_TENANT, category: 'transport', amountPaise: 20000, date: '2026-09-01',
      }),
    );
  });

  it('the tenant can update their own personal expense — unlike expenses/rentPayments, this is not immutable', async () => {
    await assertSucceeds(updateDoc(doc(asTenant(), 'personalExpenses/pe1'), { amountPaise: 50000 }));
  });

  it('a different tenant cannot update it', async () => {
    await assertFails(updateDoc(doc(asOtherTenant(), 'personalExpenses/pe1'), { amountPaise: 1 }));
  });

  it('the tenant can delete their own personal expense', async () => {
    await assertSucceeds(deleteDoc(doc(asTenant(), 'personalExpenses/pe1')));
  });

  it('a different tenant cannot delete it', async () => {
    await assertFails(deleteDoc(doc(asOtherTenant(), 'personalExpenses/pe1')));
  });
});

describe('Rent I pay — private to the paying user (DECISIONS #20)', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'myRentals/r1'), { id: 'r1', userId: OWNER_A, landlordName: 'L', address: 'A', rentPaise: 700000, startDate: '2026-09-01', dueDay: 5 });
      await setDoc(doc(db, 'myRentPayments/p1'), { id: 'p1', userId: OWNER_A, rentalId: 'r1', monthKey: '2026-09', amountPaise: 700000, paidOn: '2026-09-03', method: 'upi' });
    });
  });

  it('the user can create, read, update and delete their own records', async () => {
    const db = asOwnerA();
    await assertSucceeds(setDoc(doc(db, 'myRentals/r2'), { id: 'r2', userId: OWNER_A, landlordName: 'L2', address: 'B', rentPaise: 1, startDate: '2026-01-01', dueDay: 1 }));
    await assertSucceeds(getDoc(doc(db, 'myRentals/r1')));
    await assertSucceeds(updateDoc(doc(db, 'myRentals/r1'), { rentPaise: 800000 }));
    await assertSucceeds(getDocs(query(collection(db, 'myRentPayments'), where('userId', '==', OWNER_A))));
    await assertSucceeds(deleteDoc(doc(db, 'myRentPayments/p1')));
    await assertSucceeds(deleteDoc(doc(db, 'myRentals/r1')));
  });

  it('nobody else can read, write or delete them', async () => {
    for (const db of [asOwnerB(), asTenant(), asPublic()]) {
      await assertFails(getDoc(doc(db, 'myRentals/r1')));
      await assertFails(getDoc(doc(db, 'myRentPayments/p1')));
      await assertFails(updateDoc(doc(db, 'myRentals/r1'), { rentPaise: 1 }));
      await assertFails(deleteDoc(doc(db, 'myRentPayments/p1')));
    }
  });

  it("can't be created for, or handed over to, another user", async () => {
    await assertFails(setDoc(doc(asOwnerA(), 'myRentals/x'), { id: 'x', userId: OWNER_B, landlordName: 'L', address: 'A', rentPaise: 1, startDate: '2026-01-01', dueDay: 1 }));
    await assertFails(updateDoc(doc(asOwnerA(), 'myRentals/r1'), { userId: OWNER_B }));
    await assertFails(updateDoc(doc(asOwnerA(), 'myRentPayments/p1'), { userId: OWNER_B }));
  });
});

describe('tenant documents — owner adds, linked tenant reads (DECISIONS #22, #28)', () => {
  const meta = (over: Record<string, unknown> = {}) => ({
    ownerId: OWNER_A,
    tenancyId: 't1',
    label: 'Aadhaar',
    mimeType: 'image/jpeg',
    sizeBytes: 1234,
    createdAt: serverTimestamp(),
    ...over,
  });
  const file = (over: Record<string, unknown> = {}) => ({ ownerId: OWNER_A, tenancyId: 't1', data: 'abcd', ...over });

  beforeEach(async () => {
    await seed();
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenancies/tEnded'), { ownerId: OWNER_A, tenantUserId: null, status: 'ended' });
      await setDoc(doc(db, 'tenancyDocuments/d1'), { ...meta(), createdAt: new Date() });
      await setDoc(doc(db, 'tenancyDocumentFiles/d1'), file());
    });
  });

  it('the owner can add, read and delete documents on their active tenancy', async () => {
    const db = asOwnerA();
    await assertSucceeds(setDoc(doc(db, 'tenancyDocuments/d2'), meta()));
    await assertSucceeds(setDoc(doc(db, 'tenancyDocumentFiles/d2'), file()));
    await assertSucceeds(getDocs(query(collection(db, 'tenancyDocuments'), where('ownerId', '==', OWNER_A), where('tenancyId', '==', 't1'))));
    await assertSucceeds(getDoc(doc(db, 'tenancyDocumentFiles/d1')));
    await assertSucceeds(deleteDoc(doc(db, 'tenancyDocumentFiles/d1')));
    await assertSucceeds(deleteDoc(doc(db, 'tenancyDocuments/d1')));
  });

  it('nobody else — including a tenant not linked to that tenancy — can read, edit or delete them', async () => {
    for (const db of [asOwnerB(), asTenant(), asPublic()]) {
      await assertFails(getDoc(doc(db, 'tenancyDocuments/d1')));
      await assertFails(getDoc(doc(db, 'tenancyDocumentFiles/d1')));
      await assertFails(deleteDoc(doc(db, 'tenancyDocumentFiles/d1')));
    }
    await assertFails(updateDoc(doc(asOwnerA(), 'tenancyDocuments/d1'), { label: 'Renamed' }));
  });

  it('the tenant linked to the active tenancy can list and open them, but not delete or add', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await updateDoc(doc(ctx.firestore(), 'tenancies/t1'), { tenantUserId: TENANT });
    });
    const db = asTenant();
    await assertSucceeds(getDocs(query(collection(db, 'tenancyDocuments'), where('ownerId', '==', OWNER_A), where('tenancyId', '==', 't1'))));
    await assertSucceeds(getDoc(doc(db, 'tenancyDocuments/d1')));
    await assertSucceeds(getDoc(doc(db, 'tenancyDocumentFiles/d1')));
    await assertFails(deleteDoc(doc(db, 'tenancyDocumentFiles/d1')));
    await assertFails(deleteDoc(doc(db, 'tenancyDocuments/d1')));
    await assertFails(setDoc(doc(db, 'tenancyDocuments/t-new'), meta({ ownerId: TENANT })));
    // A query not narrowed to their tenancy can't be proven safe, so it's refused.
    await assertFails(getDocs(query(collection(db, 'tenancyDocuments'), where('ownerId', '==', OWNER_A))));
  });

  it('a moved-out tenant loses access', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await updateDoc(doc(ctx.firestore(), 'tenancies/t1'), { tenantUserId: TENANT, status: 'ended' });
    });
    await assertFails(getDoc(doc(asTenant(), 'tenancyDocuments/d1')));
    await assertFails(getDoc(doc(asTenant(), 'tenancyDocumentFiles/d1')));
  });

  it("can't be added to another owner's tenancy, an ended one, or for someone else", async () => {
    const db = asOwnerA();
    await assertFails(setDoc(doc(db, 'tenancyDocuments/x1'), meta({ tenancyId: 't2' })));
    await assertFails(setDoc(doc(db, 'tenancyDocumentFiles/x1'), file({ tenancyId: 't2' })));
    await assertFails(setDoc(doc(db, 'tenancyDocuments/x2'), meta({ tenancyId: 'tEnded' })));
    await assertFails(setDoc(doc(db, 'tenancyDocuments/x3'), meta({ ownerId: OWNER_B })));
  });

  it('rejects oversized images, other file types and extra fields', async () => {
    const db = asOwnerA();
    await assertFails(setDoc(doc(db, 'tenancyDocumentFiles/big'), file({ data: 'a'.repeat(950001) })));
    await assertSucceeds(setDoc(doc(db, 'tenancyDocumentFiles/max'), file({ data: 'a'.repeat(950000) })));
    await assertFails(setDoc(doc(db, 'tenancyDocuments/pdf'), meta({ mimeType: 'application/pdf' })));
    await assertFails(setDoc(doc(db, 'tenancyDocuments/extra'), meta({ tenantUserId: TENANT })));
    await assertFails(setDoc(doc(db, 'tenancyDocuments/nolabel'), meta({ label: '' })));
  });
});

describe('notes — private to the user who wrote them (DECISIONS #29)', () => {
  // As the app writes it: the converter drops `id` (the doc id is the id).
  const note = (_id: string, over: Record<string, unknown> = {}) => ({
    userId: TENANT,
    text: 'Gas cylinder booked',
    items: [{ text: 'Milk', done: false }],
    pinned: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...over,
  });

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'notes/n1'), { ...note('n1'), createdAt: new Date(), updatedAt: new Date() });
    });
  });

  it('the user creates, lists, edits and deletes their own notes', async () => {
    const db = asTenant();
    await assertSucceeds(setDoc(doc(db, 'notes/n2'), note('n2')));
    await assertSucceeds(getDocs(query(collection(db, 'notes'), where('userId', '==', TENANT))));
    await assertSucceeds(updateDoc(doc(db, 'notes/n1'), { pinned: true, items: [], updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(doc(db, 'notes/n1')));
  });

  it("nobody else — not the owner, another user or the public — can read or change them", async () => {
    for (const db of [asOwnerA(), asOwnerB(), asPublic()]) {
      await assertFails(getDoc(doc(db, 'notes/n1')));
      await assertFails(updateDoc(doc(db, 'notes/n1'), { pinned: true, updatedAt: serverTimestamp() }));
      await assertFails(deleteDoc(doc(db, 'notes/n1')));
    }
    await assertFails(getDocs(query(collection(asOwnerA(), 'notes'), where('userId', '==', TENANT))));
  });

  it("can't be written for someone else, handed over, or grow past the limits", async () => {
    const db = asTenant();
    await assertFails(setDoc(doc(db, 'notes/n3'), note('n3', { userId: OWNER_A })));
    await assertFails(setDoc(doc(db, 'notes/n5'), note('n5', { text: 'x'.repeat(5001) })));
    await assertFails(setDoc(doc(db, 'notes/n6'), note('n6', { items: Array.from({ length: 101 }, () => ({ text: 'a', done: false })) })));
    await assertFails(setDoc(doc(db, 'notes/n7'), note('n7', { extra: 1 })));
    await assertFails(setDoc(doc(db, 'notes/n8'), note('n8', { id: 'n8' })));
    await assertFails(updateDoc(doc(db, 'notes/n1'), { userId: OWNER_A, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'notes/n1'), { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  });
});

describe('notices — owner to the tenants of a property (DECISIONS #28)', () => {
  const notice = (over: Record<string, unknown> = {}) => ({
    ownerId: OWNER_A,
    propertyId: 'prop1',
    message: 'Water off Tuesday 10–2',
    tenantUserIds: [TENANT],
    createdAt: serverTimestamp(),
    ...over,
  });

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'notices/n1'), { ...notice(), createdAt: new Date() });
    });
  });

  it('the owner posts, lists and deletes their own notices', async () => {
    const db = asOwnerA();
    await assertSucceeds(setDoc(doc(db, 'notices/n2'), notice()));
    await assertSucceeds(getDocs(query(collection(db, 'notices'), where('ownerId', '==', OWNER_A), where('propertyId', '==', 'prop1'))));
    await assertSucceeds(deleteDoc(doc(db, 'notices/n1')));
  });

  it('goes to 1–1,000 tenants', async () => {
    const db = asOwnerA();
    const uids = (n: number) => Array.from({ length: n }, (_, i) => `tenant${i}`);
    await assertSucceeds(setDoc(doc(db, 'notices/big'), notice({ tenantUserIds: uids(1000) })));
    await assertFails(setDoc(doc(db, 'notices/tooBig'), notice({ tenantUserIds: uids(1001) })));
    await assertFails(setDoc(doc(db, 'notices/none'), notice({ tenantUserIds: [] })));
  });

  it('a tenant it was sent to can read it, and list theirs; nobody else can', async () => {
    await assertSucceeds(getDoc(doc(asTenant(), 'notices/n1')));
    await assertSucceeds(getDocs(query(collection(asTenant(), 'notices'), where('tenantUserIds', 'array-contains', TENANT))));
    const other = env.authenticatedContext('someoneElse').firestore();
    for (const db of [other, asOwnerB(), asPublic()]) await assertFails(getDoc(doc(db, 'notices/n1')));
    await assertFails(getDocs(query(collection(other, 'notices'), where('tenantUserIds', 'array-contains', TENANT))));
  });

  it('is never edited, and only its owner deletes it', async () => {
    await assertFails(updateDoc(doc(asOwnerA(), 'notices/n1'), { message: 'Changed' }));
    await assertFails(updateDoc(doc(asTenant(), 'notices/n1'), { tenantUserIds: [] }));
    await assertFails(deleteDoc(doc(asTenant(), 'notices/n1')));
    await assertFails(deleteDoc(doc(asOwnerB(), 'notices/n1')));
  });

  it('rejects a notice for someone else, empty or too long, with no one to send to, or with extra fields', async () => {
    const db = asOwnerA();
    await assertFails(setDoc(doc(db, 'notices/x1'), notice({ ownerId: OWNER_B })));
    await assertFails(setDoc(doc(db, 'notices/x2'), notice({ message: '' })));
    await assertFails(setDoc(doc(db, 'notices/x3'), notice({ message: 'a'.repeat(301) })));
    await assertSucceeds(setDoc(doc(db, 'notices/x4'), notice({ message: 'a'.repeat(300) })));
    await assertFails(setDoc(doc(db, 'notices/x5'), notice({ tenantUserIds: [] })));
    await assertFails(setDoc(doc(db, 'notices/x6'), notice({ pinned: true })));
    await assertFails(setDoc(doc(db, 'notices/x7'), notice({ createdAt: new Date('2020-01-01') })));
  });
});

describe('role escalation', () => {
  it('a user may add the owner or tenant role to themselves, but never remove one or invent one', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), `users/${TENANT}`), { roles: ['tenant'], phone: TENANT_PHONE });
    });
    const ref = doc(asTenant(), `users/${TENANT}`);
    await assertFails(updateDoc(ref, { roles: ['admin', 'tenant'] }));
    await assertFails(updateDoc(ref, { roles: ['owner'] }));
    await assertFails(updateDoc(ref, { roles: ['tenant', 'owner'], phone: '+910000000000' }));
    await assertSucceeds(updateDoc(ref, { roles: ['tenant', 'owner'] }));
    await assertFails(updateDoc(ref, { roles: ['tenant', 'owner', 'owner'] }));
  });

  it("a user cannot change another user's roles", async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), `users/${OWNER_A}`), { roles: ['owner'] });
    });
    await assertFails(updateDoc(doc(asTenant(), `users/${OWNER_A}`), { roles: ['owner', 'tenant'] }));
  });

  it('a user can save their own contact phone and sign-in email, but not another user\'s', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), `users/${OWNER_A}`), { id: OWNER_A, roles: ['owner'] });
      await setDoc(doc(ctx.firestore(), `users/${OWNER_B}`), { id: OWNER_B, roles: ['owner'] });
    });
    await assertSucceeds(updateDoc(doc(asOwnerA(), `users/${OWNER_A}`), { phone: '+919876543210', email: 'a@example.com' }));
    await assertFails(updateDoc(doc(asOwnerA(), `users/${OWNER_B}`), { phone: '+919876543210' }));
  });

  it('a user cannot set their own recovery credential directly — only a callable (Admin SDK) may', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), `users/${TENANT}`), { roles: ['owner'], phone: TENANT_PHONE });
    });
    await assertFails(
      updateDoc(doc(asTenant(), `users/${TENANT}`), {
        recoveryPhone: TENANT_PHONE,
        recoveryPinHash: 'abc123',
        recoveryPinSalt: 'def456',
      }),
    );
  });
});

describe('self-service account deletion (free-plan mode, DECISIONS #17)', () => {
  const OWNER_COLLECTIONS = [
    'properties',
    'floors',
    'units',
    'meters',
    'tenancies',
    'rentPeriods',
    'rentPayments',
    'auditEvents',
    'expenses',
    'repairs',
    'notices',
  ];

  async function seedOwnerData(deletionRequested: boolean) {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, `users/${OWNER_A}`), { id: OWNER_A, roles: ['owner'], deletionRequested });
      await setDoc(doc(db, `users/${OWNER_B}`), { id: OWNER_B, roles: ['owner'], deletionRequested: true });
      for (const c of OWNER_COLLECTIONS) {
        await setDoc(doc(db, `${c}/a1`), { ownerId: OWNER_A });
        await setDoc(doc(db, `${c}/b1`), { ownerId: OWNER_B });
      }
    });
  }

  // rentPeriods excepted: a corrected move-in date removes unpaid months
  // (see "correcting a move-in date" below). Notices too: the owner may
  // delete one at any time.
  it.each(OWNER_COLLECTIONS.filter(c => c !== 'rentPeriods' && c !== 'notices'))('an owner cannot delete their own %s doc without first requesting deletion', async c => {
    await seedOwnerData(false);
    await assertFails(deleteDoc(doc(asOwnerA(), `${c}/a1`)));
  });

  it.each(OWNER_COLLECTIONS)('an owner who requested deletion can delete their own %s doc', async c => {
    await seedOwnerData(true);
    await assertSucceeds(deleteDoc(doc(asOwnerA(), `${c}/a1`)));
  });

  it.each(OWNER_COLLECTIONS)("requesting deletion never lets an owner delete another owner's %s doc", async c => {
    await seedOwnerData(true);
    await assertFails(deleteDoc(doc(asOwnerA(), `${c}/b1`)));
  });

  it('an owner can flag their own user doc for deletion', async () => {
    await seedOwnerData(false);
    await assertSucceeds(updateDoc(doc(asOwnerA(), `users/${OWNER_A}`), { deletionRequested: true }));
  });

  it('a user doc can only be deleted by its user, and only once flagged', async () => {
    await seedOwnerData(false);
    await assertFails(deleteDoc(doc(asOwnerA(), `users/${OWNER_A}`)));
    await updateDoc(doc(asOwnerA(), `users/${OWNER_A}`), { deletionRequested: true });
    await assertFails(deleteDoc(doc(asOwnerA(), `users/${OWNER_B}`)));
    await assertSucceeds(deleteDoc(doc(asOwnerA(), `users/${OWNER_A}`)));
  });

  it('payments stay immutable — the deletion flag does not unlock updates', async () => {
    await seedOwnerData(true);
    await assertFails(updateDoc(doc(asOwnerA(), 'rentPayments/a1'), { amountPaise: 1 }));
  });
});

describe('free-plan invite codes (DECISIONS #24)', () => {
  const CODE = 'ABCD2345';
  const NEW_TENANT = 'newTenant';
  const asNewTenant = () => env.authenticatedContext(NEW_TENANT).firestore();
  const inHours = (h: number) => new Date(Date.now() + h * 3600_000);

  async function seedCode(expiresAt = inHours(48), linkCode = CODE) {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenancies/t1'), {
        ownerId: OWNER_A, tenantUserId: null, status: 'active', tenantName: 'Rahul', linkCode, linkCodeExpiresAt: expiresAt,
      });
      await setDoc(doc(db, `linkCodes/${CODE}`), { ownerId: OWNER_A, tenancyId: 't1', expiresAt });
      await setDoc(doc(db, 'rentPeriods/r1'), { ownerId: OWNER_A, tenancyId: 't1', tenantUserId: null });
      await setDoc(doc(db, 'rentPayments/p9'), { ownerId: OWNER_A, tenancyId: 't1', tenantUserId: 'oldAccount', amountPaise: 1 });
      await setDoc(doc(db, `users/${NEW_TENANT}`), { id: NEW_TENANT, roles: [] });
    });
  }

  function claim(db: ReturnType<typeof asNewTenant>) {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tenancies/t1'), {
      tenantUserId: NEW_TENANT, claimedAt: serverTimestamp(), linkCode: null, linkCodeExpiresAt: null,
    });
    batch.delete(doc(db, `linkCodes/${CODE}`));
    return batch.commit();
  }

  beforeEach(seed);

  it('owner can create a code for their own active tenancy, not for another owner\'s', async () => {
    await assertSucceeds(setDoc(doc(asOwnerA(), 'linkCodes/QRST6789'), { ownerId: OWNER_A, tenancyId: 't1', expiresAt: inHours(48) }));
    await assertFails(setDoc(doc(asOwnerA(), 'linkCodes/QRST6788'), { ownerId: OWNER_A, tenancyId: 't2', expiresAt: inHours(48) }));
  });

  it('rejects a badly formed code, extra fields, or a far-off expiry', async () => {
    await assertFails(setDoc(doc(asOwnerA(), 'linkCodes/abc'), { ownerId: OWNER_A, tenancyId: 't1', expiresAt: inHours(48) }));
    await assertFails(setDoc(doc(asOwnerA(), 'linkCodes/QRST6789'), { ownerId: OWNER_A, tenancyId: 't1', expiresAt: inHours(48), x: 1 }));
    await assertFails(setDoc(doc(asOwnerA(), 'linkCodes/QRST6789'), { ownerId: OWNER_A, tenancyId: 't1', expiresAt: inHours(24 * 30) }));
  });

  it('anyone signed in can fetch a code by its exact value, but nobody can list codes', async () => {
    await seedCode();
    await assertSucceeds(getDoc(doc(asNewTenant(), `linkCodes/${CODE}`)));
    await assertFails(getDocs(collection(asNewTenant(), 'linkCodes')));
    await assertFails(getDoc(doc(asPublic(), `linkCodes/${CODE}`)));
  });

  it('a tenant links with a valid code, consuming it', async () => {
    await seedCode();
    await assertSucceeds(claim(asNewTenant()));
    await assertSucceeds(getDoc(doc(asNewTenant(), 'tenancies/t1')));
  });

  it('the code must be consumed in the same batch (single use)', async () => {
    await seedCode();
    const db = asNewTenant();
    await assertFails(
      updateDoc(doc(db, 'tenancies/t1'), { tenantUserId: NEW_TENANT, claimedAt: serverTimestamp(), linkCode: null, linkCodeExpiresAt: null }),
    );
  });

  it('an expired code cannot link', async () => {
    await seedCode(inHours(-1));
    await assertFails(claim(asNewTenant()));
  });

  it('a code for a different tenancy cannot link this one', async () => {
    await seedCode();
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), `linkCodes/${CODE}`), { ownerId: OWNER_A, tenancyId: 'other', expiresAt: inHours(48) });
    });
    await assertFails(claim(asNewTenant()));
  });

  it('the claim may not change anything else on the tenancy', async () => {
    await seedCode();
    const db = asNewTenant();
    const batch = writeBatch(db);
    batch.update(doc(db, 'tenancies/t1'), { tenantUserId: NEW_TENANT, linkCode: null, linkCodeExpiresAt: null, monthlyRentPaise: 1 });
    batch.delete(doc(db, `linkCodes/${CODE}`));
    await assertFails(batch.commit());
  });

  it('a stranger cannot delete an owner\'s code', async () => {
    await seedCode();
    await assertFails(deleteDoc(doc(asNewTenant(), `linkCodes/${CODE}`)));
    await assertSucceeds(deleteDoc(doc(asOwnerA(), `linkCodes/${CODE}`)));
  });

  it('a linked tenant can read and stamp their uid on the tenancy\'s rent records; others cannot', async () => {
    await seedCode();
    await assertFails(getDocs(query(collection(asNewTenant(), 'rentPeriods'), where('tenancyId', '==', 't1'))));
    await claim(asNewTenant());
    const db = asNewTenant();
    await assertSucceeds(getDocs(query(collection(db, 'rentPeriods'), where('tenancyId', '==', 't1'))));
    await assertSucceeds(getDocs(query(collection(db, 'rentPayments'), where('tenancyId', '==', 't1'))));
    await assertSucceeds(updateDoc(doc(db, 'rentPeriods/r1'), { tenantUserId: NEW_TENANT }));
    await assertSucceeds(updateDoc(doc(db, 'rentPayments/p9'), { tenantUserId: NEW_TENANT }));
    await assertFails(updateDoc(doc(db, 'rentPayments/p9'), { amountPaise: 999 }));
    await assertFails(updateDoc(doc(asOwnerB(), 'rentPeriods/r1'), { tenantUserId: OWNER_B }));
  });

  it('a user may add the tenant role to themselves after linking', async () => {
    await seedCode();
    const db = asNewTenant();
    await assertFails(updateDoc(doc(db, `users/${NEW_TENANT}`), { roles: ['tenant', 'admin'] }));
    await assertSucceeds(updateDoc(doc(db, `users/${NEW_TENANT}`), { roles: ['tenant'] }));
  });
});
