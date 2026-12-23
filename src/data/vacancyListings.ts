import { arrayUnion, deleteDoc, setDoc, updateDoc } from '@react-native-firebase/firestore';
import type { VacancyListing } from '@domain/vacancyListing';
import { vacancyListingDocRef } from './refs';

/** Publishes (or renews / edits) a unit's public listing. Reports already
 *  made against it are kept: renewing does not clear them. */
export async function saveVacancyListing(listing: Omit<VacancyListing, 'reportedBy'>, existingReports: readonly string[] = []): Promise<void> {
  const { id, ...fields } = listing;
  await setDoc(vacancyListingDocRef(id), { ...fields, id, reportedBy: [...existingReports] });
}

export async function removeVacancyListing(unitId: string): Promise<void> {
  await deleteDoc(vacancyListingDocRef(unitId));
}

/** Adds the viewer to the listing's reports (once — rules check it). */
export async function reportVacancyListing(unitId: string, viewerId: string): Promise<void> {
  await updateDoc(vacancyListingDocRef(unitId), { reportedBy: arrayUnion(viewerId) });
}
