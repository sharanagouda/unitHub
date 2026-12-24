import { currentT as t } from '@i18n';
import { EmailAuthProvider, deleteUser, reauthenticateWithCredential, signOut } from '@react-native-firebase/auth';
import { collection, getDocs, query, updateDoc, where, writeBatch } from '@react-native-firebase/firestore';
import { asUserId } from '@domain/ids';
import { firestoreDb } from '@data/firestore';
import { userDocRef } from '@data/refs';
import { authInstance } from './auth';

/** Every root collection whose docs carry `ownerId`, children before
 *  parents so a failure part-way never leaves a property without its
 *  rent history while that history still exists elsewhere. Same set as
 *  functions/src/logic/deleteAccount.ts's OWNER_COLLECTIONS. */
export const OWNER_COLLECTIONS = [
  'tenancyDocumentFiles',
  'tenancyDocuments',
  'notices',
  'rentPayments',
  'rentPeriods',
  'auditEvents',
  'repairs',
  'expenses',
  'tenancies',
  'listings',
  'meterReadings',
  'meters',
  'units',
  'floors',
  'properties',
] as const;

/** Well under Firestore's 500-writes-per-batch limit. */
const BATCH_SIZE = 400;

/**
 * Account deletion without Cloud Functions — the free-plan counterpart to
 * the deleteAccount callable (docs/DECISIONS.md #17). Free-plan mode is
 * owner-only, so this deletes everything the signed-in owner owns, plus
 * any personal expenses and "Rent I pay" records, then the user doc, then
 * the login.
 *
 *  1. Flag the user doc `deletionRequested: true` — firestore.rules only
 *     allows these hard deletes after that.
 *  2. Delete the data, then the user doc itself (last: the rules check
 *     the flag on it).
 *  3. Delete the Auth user. An email account must pass `password`: it is
 *     checked first (re-authentication), before anything is deleted, so a
 *     wrong password changes nothing and the login can't be left behind
 *     after its data is gone. An anonymous account can't re-authenticate,
 *     so if Firebase demands a recent sign-in there it's skipped — that
 *     orphaned anonymous login holds no data and no personal details.
 *  4. Sign out, so a fresh anonymous session starts at the role choice.
 *
 * Every step is idempotent, so an interrupted run can just be retried.
 */
export async function selfDeleteAccount(password?: string): Promise<void> {
  const user = authInstance().currentUser;
  if (!user) throw new Error(t('common.notSignedIn'));
  if (user.email) {
    if (!password) throw new Error(t('actions.needPasswordToDelete'));
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  }
  const uid = user.uid;
  const db = firestoreDb();
  const userRef = userDocRef(asUserId(uid));

  await updateDoc(userRef, { deletionRequested: true });

  const refs = [];
  for (const name of OWNER_COLLECTIONS) {
    const snap = await getDocs(query(collection(db, name), where('ownerId', '==', uid)));
    refs.push(...snap.docs.map(d => d.ref));
  }
  const personal = await getDocs(query(collection(db, 'personalExpenses'), where('tenantUserId', '==', uid)));
  refs.push(...personal.docs.map(d => d.ref));
  for (const name of ['myRentPayments', 'myRentals', 'notes']) {
    const snap = await getDocs(query(collection(db, name), where('userId', '==', uid)));
    refs.push(...snap.docs.map(d => d.ref));
  }

  for (let i = 0; i < refs.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(i, i + BATCH_SIZE)) batch.delete(ref);
    await batch.commit();
  }

  const last = writeBatch(db);
  last.delete(userRef);
  await last.commit();

  if (user.email) {
    await deleteUser(user); // just re-authenticated, so this must succeed
  } else {
    try {
      await deleteUser(user);
    } catch {
      // e.g. auth/requires-recent-login on an anonymous account — step 3.
    }
  }
  await signOut(authInstance()).catch(() => {});
}
