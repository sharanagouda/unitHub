import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { generateLinkCode } from './lib/linkCode';
import { db } from './lib/admin';
import { CALLABLE_OPTIONS } from './lib/callable';

interface CreateLinkCodeData {
  tenancyId: string;
}

const VALID_HOURS = 48;
const MS_PER_HOUR = 60 * 60 * 1000;

function isCreateLinkCodeData(data: unknown): data is CreateLinkCodeData {
  return typeof data === 'object' && data !== null && typeof (data as Record<string, unknown>).tenancyId === 'string';
}

/**
 * Mints a short, human-typeable code for a tenancy — the free-of-cost
 * replacement for createTenantInvite's phone-verified invite link. Works
 * on an unclaimed tenancy (first link) or one that's already claimed
 * (re-link, e.g. the tenant lost access to their anonymous account and
 * needs to get back in) — see redeemLinkCode.ts, which backfills the new
 * uid across the tenancy's existing rentPeriods/rentPayments either way, so
 * a re-link recovers the full history. Whoever has the code can redeem it;
 * there's no identity check beyond that, so it's single-use and short-lived.
 */
export const createLinkCode = onCall<CreateLinkCodeData>(CALLABLE_OPTIONS, async request => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in first.');
  }
  if (!isCreateLinkCodeData(request.data)) {
    throw new HttpsError('invalid-argument', 'tenancyId is required.');
  }

  const { tenancyId } = request.data;
  const tenancyRef = db.collection('tenancies').doc(tenancyId);
  const tenancySnap = await tenancyRef.get();

  if (!tenancySnap.exists) {
    throw new HttpsError('not-found', 'Tenancy not found.');
  }
  const tenancy = tenancySnap.data()!;

  if (tenancy.ownerId !== request.auth.uid) {
    throw new HttpsError('permission-denied', 'You do not own this tenancy.');
  }
  if (tenancy.status !== 'active') {
    throw new HttpsError('failed-precondition', 'This tenancy is not active.');
  }

  // Re-roll once on a collision against another currently-active code —
  // vanishingly unlikely at ~30 bits of entropy, but cheap to rule out.
  let code = generateLinkCode();
  const collision = await db.collection('tenancies').where('linkCode', '==', code).limit(1).get();
  if (!collision.empty) {
    code = generateLinkCode();
  }

  const expiresAtMillis = Date.now() + VALID_HOURS * MS_PER_HOUR;
  const linkCodeExpiresAt = Timestamp.fromMillis(expiresAtMillis);
  await tenancyRef.update({ linkCode: code, linkCodeExpiresAt });

  return { tenancyId, code, expiresAtMillis };
});
