import { useMemo } from 'react';
import { asUserId } from '@domain/ids';
import { DEFAULT_RENT_COLLECTION, type RentCollection } from '@domain/rent/collection';
import { userDocRef } from '@data/refs';
import { useDoc } from './useDoc';

/** The owner's rent-collection setting — arrears until the user doc says otherwise. */
export function useRentCollection(uid: string): RentCollection {
  const ref = useMemo(() => userDocRef(asUserId(uid)), [uid]);
  const { data } = useDoc(ref);
  return data?.rentCollection ?? DEFAULT_RENT_COLLECTION;
}
