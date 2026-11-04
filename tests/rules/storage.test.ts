// This is the second rules-test file to call initializeTestEnvironment
// against the 'demo-unithub' project (firestore.test.ts is the other) — two
// separate calls racing to (re)configure the same live emulator's rules
// under Jest's default parallel workers causes spurious "evaluation error"/
// "Null value error" denials in EITHER file, unrelated to anything either
// actually tests. package.json's test:rules script runs with --runInBand
// specifically to serialize this; don't drop that flag.
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { doc, setDoc } from 'firebase/firestore';

let env: RulesTestEnvironment;

const OWNER_A = 'ownerA';
const OWNER_B = 'ownerB';
const TENANT = 'tenantU';
const OTHER_TENANT = 'tenantOther';
const DAY_MS = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-unithub',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  });
});

afterAll(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
});

/** Seed as admin, bypassing rules — the Storage rule's firestore.get() reads
 *  this same doc, so a repair must exist before any Storage op against it
 *  can be exercised at all. */
async function seedRepair(id: string, over: Record<string, unknown> = {}) {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), `repairs/${id}`), {
      ownerId: OWNER_A, tenancyId: 't1', unitId: 'u1', tenantUserId: TENANT,
      accessExpiresAt: null, reportedByUid: TENANT, title: 'Leaking tap', photoUrls: [],
      status: 'open', reportedAt: new Date(), completedAt: null, completedBy: null, expenseId: null,
      ...over,
    });
  });
}

const asOwnerA = () => env.authenticatedContext(OWNER_A).storage();
const asOwnerB = () => env.authenticatedContext(OWNER_B).storage();
const asTenant = () => env.authenticatedContext(TENANT).storage();
const asOtherTenant = () => env.authenticatedContext(OTHER_TENANT).storage();
const asPublic = () => env.unauthenticatedContext().storage();

const SMALL_IMAGE = new Uint8Array([1, 2, 3, 4]);
const OVERSIZED_IMAGE = new Uint8Array(6 * 1024 * 1024);

describe('repair photos', () => {
  beforeEach(() => seedRepair('r1'));

  it("the repair's owner can read a photo", async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await ctx.storage().ref('repairs/r1/photo1.jpg').put(SMALL_IMAGE, { contentType: 'image/jpeg' });
    });
    await assertSucceeds(asOwnerA().ref('repairs/r1/photo1.jpg').getDownloadURL());
  });

  it("the repair's reporting tenant can read a photo", async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await ctx.storage().ref('repairs/r1/photo1.jpg').put(SMALL_IMAGE, { contentType: 'image/jpeg' });
    });
    await assertSucceeds(asTenant().ref('repairs/r1/photo1.jpg').getDownloadURL());
  });

  it("a different owner cannot read owner A's repair photo", async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await ctx.storage().ref('repairs/r1/photo1.jpg').put(SMALL_IMAGE, { contentType: 'image/jpeg' });
    });
    await assertFails(asOwnerB().ref('repairs/r1/photo1.jpg').getDownloadURL());
  });

  it('a different tenant cannot read it', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await ctx.storage().ref('repairs/r1/photo1.jpg').put(SMALL_IMAGE, { contentType: 'image/jpeg' });
    });
    await assertFails(asOtherTenant().ref('repairs/r1/photo1.jpg').getDownloadURL());
  });

  it('the public cannot read it', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await ctx.storage().ref('repairs/r1/photo1.jpg').put(SMALL_IMAGE, { contentType: 'image/jpeg' });
    });
    await assertFails(asPublic().ref('repairs/r1/photo1.jpg').getDownloadURL());
  });

  it('the owner can upload a photo', async () => {
    await assertSucceeds(asOwnerA().ref('repairs/r1/photo1.jpg').put(SMALL_IMAGE, { contentType: 'image/jpeg' }));
  });

  it('the reporting tenant can upload a photo', async () => {
    await assertSucceeds(asTenant().ref('repairs/r1/photo1.jpg').put(SMALL_IMAGE, { contentType: 'image/jpeg' }));
  });

  it('a different tenant cannot upload a photo', async () => {
    await assertFails(asOtherTenant().ref('repairs/r1/photo1.jpg').put(SMALL_IMAGE, { contentType: 'image/jpeg' }));
  });

  it('an unauthenticated caller cannot upload a photo', async () => {
    await assertFails(asPublic().ref('repairs/r1/photo1.jpg').put(SMALL_IMAGE, { contentType: 'image/jpeg' }));
  });

  it('an oversized upload is rejected', async () => {
    await assertFails(asOwnerA().ref('repairs/r1/photo1.jpg').put(OVERSIZED_IMAGE, { contentType: 'image/jpeg' }));
  });

  it('a non-image upload is rejected', async () => {
    await assertFails(asOwnerA().ref('repairs/r1/photo1.jpg').put(SMALL_IMAGE, { contentType: 'text/plain' }));
  });

  it('nobody may delete a repair photo, not even the owner', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await ctx.storage().ref('repairs/r1/photo1.jpg').put(SMALL_IMAGE, { contentType: 'image/jpeg' });
    });
    await assertFails(asOwnerA().ref('repairs/r1/photo1.jpg').delete());
  });

  it("a tenant past the retention window loses photo access, same as the repair doc itself", async () => {
    await seedRepair('r-expired', { accessExpiresAt: new Date(Date.now() - 30 * DAY_MS) });
    await env.withSecurityRulesDisabled(async ctx => {
      await ctx.storage().ref('repairs/r-expired/photo1.jpg').put(SMALL_IMAGE, { contentType: 'image/jpeg' });
    });
    await assertFails(asTenant().ref('repairs/r-expired/photo1.jpg').getDownloadURL());
  });
});
