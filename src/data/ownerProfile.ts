import { useEffect } from 'react';
import { getDocs } from '@react-native-firebase/firestore';
import type { UserId } from '@domain/ids';
import type { UserDoc } from './schemas/user';
import { newBatch, tenanciesByOwner } from './refs';

/** What the tenant sees of the owner, copied onto each tenancy (DECISIONS #30). */
export interface OwnerProfile {
  ownerName: string;
  ownerPhone: string;
  ownerPan: string;
  ownerUpiId: string;
}

/** The owner's user doc → the fields copied onto their tenancies; unset fields become "". */
export function ownerProfileOf(
  user: Pick<UserDoc, 'name' | 'phone' | 'pan' | 'upiId'> | null | undefined,
): OwnerProfile {
  return {
    ownerName: user?.name?.trim() ?? '',
    ownerPhone: user?.phone ?? '',
    ownerPan: user?.pan ?? '',
    ownerUpiId: user?.upiId ?? '',
  };
}

/** A tenancy's copy of the profile; any field may be missing. */
type ProfileCopy = { [K in keyof OwnerProfile]?: string | undefined };

/** True when the tenancy's copy differs from `profile`. */
export function ownerProfileStale(tenancy: ProfileCopy, profile: OwnerProfile): boolean {
  return (Object.keys(profile) as (keyof OwnerProfile)[]).some(k => (tenancy[k] ?? '') !== profile[k]);
}

/**
 * Writes the owner's profile onto every tenancy that doesn't already have
 * it, ended ones included (their tenants still open old receipts). Batched
 * in 400s, under Firestore's 500-write limit.
 */
export async function syncOwnerProfile(ownerId: UserId, profile: OwnerProfile): Promise<void> {
  const snap = await getDocs(tenanciesByOwner(ownerId));
  const stale = (snap?.docs ?? []).filter(d => ownerProfileStale(d.data(), profile));
  for (let i = 0; i < stale.length; i += 400) {
    const batch = newBatch();
    for (const d of stale.slice(i, i + 400)) batch.update(d.ref, { ...profile });
    await batch.commit();
  }
}

/**
 * Keeps an owner's tenancies' copy of their profile current: tenancies made
 * before DECISIONS #30, or edited on another device. Runs from the owner's
 * Home once the user doc and tenancies have loaded, and only writes when
 * something differs.
 */
export function useOwnerProfileSync(
  ownerId: UserId,
  user: Pick<UserDoc, 'name' | 'phone' | 'pan' | 'upiId'> | null | undefined,
  tenancies: readonly ProfileCopy[],
): void {
  const profile = user ? ownerProfileOf(user) : null;
  const stale = profile !== null && tenancies.some(t => ownerProfileStale(t, profile));
  const key = profile ? JSON.stringify(profile) : '';
  useEffect(() => {
    if (!stale || !key) return;
    syncOwnerProfile(ownerId, JSON.parse(key) as OwnerProfile).catch(() => {});
  }, [ownerId, stale, key]);
}
