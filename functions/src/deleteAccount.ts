import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { db } from './lib/admin';
import { CALLABLE_OPTIONS } from './lib/callable';
import {
  OWNER_COLLECTIONS,
  TENANT_UNLINK_COLLECTIONS,
  repairActionForTenant,
  type RepairForDeletion,
} from './logic/deleteAccount';

async function deleteStoragePrefix(prefix: string): Promise<void> {
  try {
    await getStorage().bucket().deleteFiles({ prefix, force: true });
  } catch (err) {
    // A missing bucket/prefix must not strand a half-deleted account —
    // Firestore data and the login are what actually identify the user.
    logger.warn('deleteAccount: storage cleanup failed', { prefix, err });
  }
}

/**
 * Permanently deletes the caller's account — see logic/deleteAccount.ts for
 * exactly what is deleted vs. unlinked. Order matters: data first, the
 * Auth user last, so a failure part-way can simply be retried by the same
 * still-signed-in user (every step is idempotent).
 */
export const deleteAccount = onCall(CALLABLE_OPTIONS, async request => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in first.');
  }
  const uid = request.auth.uid;
  const writer = db.bulkWriter();

  // --- as an owner: delete everything they own --------------------------
  for (const name of OWNER_COLLECTIONS) {
    const snap = await db.collection(name).where('ownerId', '==', uid).get();
    for (const doc of snap.docs) {
      if (name === 'properties') {
        await deleteStoragePrefix(`properties/${doc.id}/`);
        await db.recursiveDelete(doc.ref, writer);
      } else {
        if (name === 'repairs') await deleteStoragePrefix(`repairs/${doc.id}/`);
        void writer.delete(doc.ref);
      }
    }
  }

  // --- as a tenant: delete own data, unlink from owners' records --------
  const personal = await db.collection('personalExpenses').where('tenantUserId', '==', uid).get();
  for (const doc of personal.docs) void writer.delete(doc.ref);

  // "Rent I pay" records (docs/DECISIONS.md #20) and private notes (#29).
  for (const name of ['myRentPayments', 'myRentals', 'notes']) {
    const snap = await db.collection(name).where('userId', '==', uid).get();
    for (const doc of snap.docs) void writer.delete(doc.ref);
  }

  for (const name of TENANT_UNLINK_COLLECTIONS) {
    const snap = await db.collection(name).where('tenantUserId', '==', uid).get();
    for (const doc of snap.docs) void writer.update(doc.ref, { tenantUserId: null });
  }

  const [reported, linked] = await Promise.all([
    db.collection('repairs').where('reportedByUid', '==', uid).get(),
    db.collection('repairs').where('tenantUserId', '==', uid).get(),
  ]);
  const repairs = new Map([...reported.docs, ...linked.docs].map(d => [d.id, d]));
  for (const doc of repairs.values()) {
    const action = repairActionForTenant(uid, doc.data() as RepairForDeletion);
    if (action === 'delete') {
      await deleteStoragePrefix(`repairs/${doc.id}/`);
      void writer.delete(doc.ref);
    } else if (action === 'unlink') {
      void writer.update(doc.ref, { tenantUserId: null });
    }
  }

  void writer.delete(db.collection('users').doc(uid));
  await writer.close();

  // --- finally, the login itself ----------------------------------------
  try {
    await getAuth().deleteUser(uid);
  } catch (err) {
    if ((err as { code?: string }).code !== 'auth/user-not-found') throw err;
  }

  return { uid };
});
