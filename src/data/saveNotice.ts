import { deleteDoc, doc, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import type { PropertyId, UserId } from '@domain/ids';
import { NOTICE_MAX_LENGTH } from '@domain/notices';
import { noticeDocRef, noticesCol } from './refs';

/** Posts a notice to the given tenants (docs/DECISIONS.md #28). */
export async function postNotice(input: {
  ownerId: UserId;
  propertyId: PropertyId;
  message: string;
  tenantUserIds: readonly string[];
}): Promise<void> {
  const message = input.message.trim().slice(0, NOTICE_MAX_LENGTH);
  if (!message) throw new Error('Write the notice first.');
  if (input.tenantUserIds.length === 0) throw new Error('No tenant to send this to.');
  const ref = doc(noticesCol());
  await setDoc(noticeDocRef(ref.id), {
    id: ref.id,
    ownerId: input.ownerId,
    propertyId: input.propertyId,
    message,
    tenantUserIds: [...input.tenantUserIds],
    createdAt: serverTimestamp(),
  });
}

export async function deleteNotice(id: string): Promise<void> {
  await deleteDoc(noticeDocRef(id));
}
