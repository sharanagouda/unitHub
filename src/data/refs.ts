import {
  collection,
  doc,
  query,
  where,
  writeBatch,
  type CollectionReference,
  type DocumentReference,
  type Query,
} from '@react-native-firebase/firestore';
import { ref, type StorageReference } from '@react-native-firebase/storage';
import type {
  ExpenseId,
  FloorId,
  MeterId,
  PaymentId,
  PersonalExpenseId,
  PropertyId,
  RentPeriodId,
  RepairId,
  TenancyId,
  UnitId,
  UserId,
} from '@domain/ids';
import { docConverter } from './converter';
import { firestoreDb } from './firestore';
import { storageInstance } from '@lib/storage';
import { expenseDocSchema, type ExpenseDoc } from './schemas/expense';
import { floorDocSchema, type FloorDoc } from './schemas/floor';
import { meterDocSchema, type MeterDoc } from './schemas/meter';
import { meterReadingDocSchema, type MeterReadingDoc } from './schemas/meterReading';
import { paymentDocSchema, type PaymentDoc } from './schemas/payment';
import { personalExpenseDocSchema, type PersonalExpenseDoc } from './schemas/personalExpense';
import { noticeSchema, type NoticeDoc } from './schemas/notice';
import { noteSchema, type NoteDoc } from './schemas/note';
import { myRentalDocSchema, myRentPaymentDocSchema, type MyRentalDoc, type MyRentPaymentDoc } from './schemas/myRent';
import { propertyDocSchema, type PropertyDoc } from './schemas/property';
import { repairDocSchema, type RepairDoc } from './schemas/repair';
import { rentPeriodDocSchema, type RentPeriodDoc } from './schemas/rentPeriod';
import { tenancyDocSchema, type TenancyDoc } from './schemas/tenancy';
import {
  tenancyDocumentFileSchema,
  tenancyDocumentSchema,
  type TenancyDocumentDoc,
  type TenancyDocumentFileDoc,
} from './schemas/tenancyDocument';
import { unitDocSchema, type UnitDoc } from './schemas/unit';
import { userDocSchema, type UserDoc } from './schemas/user';
import { vacancyListingDocSchema, type VacancyListingDoc } from './schemas/vacancyListing';

const usersConverter = docConverter(userDocSchema);
const expensesConverter = docConverter(expenseDocSchema);
const personalExpensesConverter = docConverter(personalExpenseDocSchema);
const tenanciesConverter = docConverter(tenancyDocSchema);
const rentPeriodsConverter = docConverter(rentPeriodDocSchema);
const rentPaymentsConverter = docConverter(paymentDocSchema);
const propertiesConverter = docConverter(propertyDocSchema);
const floorsConverter = docConverter(floorDocSchema);
const unitsConverter = docConverter(unitDocSchema);
const metersConverter = docConverter(meterDocSchema);
const meterReadingsConverter = docConverter(meterReadingDocSchema);
const repairsConverter = docConverter(repairDocSchema);
const vacancyListingsConverter = docConverter(vacancyListingDocSchema);

// --- users -------------------------------------------------------------

export const usersCol = (): CollectionReference<UserDoc> =>
  collection(firestoreDb(), 'users').withConverter(usersConverter);

export const userDocRef = (id: UserId): DocumentReference<UserDoc> => doc(usersCol(), id);

// --- tenancies -----------------------------------------------------------

export const tenanciesCol = (): CollectionReference<TenancyDoc> =>
  collection(firestoreDb(), 'tenancies').withConverter(tenanciesConverter);

export const tenancyDocRef = (id: TenancyId): DocumentReference<TenancyDoc> =>
  doc(tenanciesCol(), id);

/** An owner's tenancies — active and ended both, so the owner's list can
 *  show history, not just who's currently renting. Single-field equality,
 *  no composite index needed. */
export const tenanciesByOwner = (ownerId: UserId): Query<TenancyDoc> =>
  query(tenanciesCol(), where('ownerId', '==', ownerId));

/** A tenant's tenancies — docs/tenant-claim.md's "one phone, two units"
 *  case: this can return more than one. */
export const tenanciesByTenant = (tenantUserId: UserId): Query<TenancyDoc> =>
  query(tenanciesCol(), where('tenantUserId', '==', tenantUserId));

// --- rent periods --------------------------------------------------------

/**
 * Who is reading a tenancy's ledger. Firestore rules are not filters: a
 * query is only allowed if the rules can prove *every* doc it could return
 * is readable, so a bare `tenancyId ==` query is denied outright — the
 * caller has to add the same field the rule checks (`ownerId` for the
 * owner, `tenantUserId` for the tenant; see firestore.rules).
 */
export type LedgerViewer = { role: 'owner' | 'tenant'; uid: UserId };

const viewerField = (viewer: LedgerViewer) => (viewer.role === 'owner' ? 'ownerId' : 'tenantUserId');

export const rentPeriodsCol = (): CollectionReference<RentPeriodDoc> =>
  collection(firestoreDb(), 'rentPeriods').withConverter(rentPeriodsConverter);

export const rentPeriodDocRef = (id: RentPeriodId): DocumentReference<RentPeriodDoc> =>
  doc(rentPeriodsCol(), id);

export const rentPeriodsByTenancy = (tenancyId: TenancyId, viewer: LedgerViewer): Query<RentPeriodDoc> =>
  query(rentPeriodsCol(), where('tenancyId', '==', tenancyId), where(viewerField(viewer), '==', viewer.uid));

/** Every rent period across all of an owner's tenancies — symmetric with
 *  `tenanciesByOwner`. Used by the owner dashboard to aggregate rent
 *  collected/pending for the current period without a per-tenancy fetch. */
export const rentPeriodsByOwner = (ownerId: UserId): Query<RentPeriodDoc> =>
  query(rentPeriodsCol(), where('ownerId', '==', ownerId));

/** Every rent period across all of a tenant's tenancies — symmetric with
 *  `rentPeriodsByOwner`/`tenanciesByTenant`. Used by TenantHomeScreen to
 *  show each tenancy's current-month status without a per-tenancy fetch
 *  (the "one phone, two units" case — docs/tenant-claim.md). */
export const rentPeriodsByTenant = (tenantUserId: UserId): Query<RentPeriodDoc> =>
  query(rentPeriodsCol(), where('tenantUserId', '==', tenantUserId));

// --- rent payments ---------------------------------------------------------

export const rentPaymentsCol = (): CollectionReference<PaymentDoc> =>
  collection(firestoreDb(), 'rentPayments').withConverter(rentPaymentsConverter);

export const paymentDocRef = (id: PaymentId): DocumentReference<PaymentDoc> =>
  doc(rentPaymentsCol(), id);

export const rentPaymentsByTenancy = (tenancyId: TenancyId, viewer: LedgerViewer): Query<PaymentDoc> =>
  query(rentPaymentsCol(), where('tenancyId', '==', tenancyId), where(viewerField(viewer), '==', viewer.uid));

/** Every payment across all of an owner's tenancies — symmetric with
 *  rentPeriodsByOwner. Used by RentListScreen to show each tenancy's last
 *  paid-on date without a per-tenancy fetch. */
export const rentPaymentsByOwner = (ownerId: UserId): Query<PaymentDoc> =>
  query(rentPaymentsCol(), where('ownerId', '==', ownerId));

/** Every payment across all of a tenant's tenancies — symmetric with
 *  rentPaymentsByOwner/rentPeriodsByTenant. Used by TenantHomeScreen to
 *  show each tenancy's current-month status and last paid-on date without
 *  a per-tenancy fetch. */
export const rentPaymentsByTenant = (tenantUserId: UserId): Query<PaymentDoc> =>
  query(rentPaymentsCol(), where('tenantUserId', '==', tenantUserId));

// --- properties ------------------------------------------------------------

export const propertiesCol = (): CollectionReference<PropertyDoc> =>
  collection(firestoreDb(), 'properties').withConverter(propertiesConverter);

export const propertyDocRef = (id: PropertyId): DocumentReference<PropertyDoc> =>
  doc(propertiesCol(), id);

export const propertiesByOwner = (ownerId: UserId): Query<PropertyDoc> =>
  query(propertiesCol(), where('ownerId', '==', ownerId));

// --- floors ------------------------------------------------------------

export const floorsCol = (): CollectionReference<FloorDoc> =>
  collection(firestoreDb(), 'floors').withConverter(floorsConverter);

export const floorDocRef = (id: FloorId): DocumentReference<FloorDoc> => doc(floorsCol(), id);

/** `ownerId` is required, not just `propertyId` — see `LedgerViewer`'s doc
 *  comment above: a query the rules can't prove safe is denied outright, and
 *  `floors`' rule checks `ownerId`, not `propertyId`. */
export const floorsByProperty = (propertyId: PropertyId, ownerId: UserId): Query<FloorDoc> =>
  query(floorsCol(), where('propertyId', '==', propertyId), where('ownerId', '==', ownerId));

/** Every floor across all of this owner's properties — symmetric with
 *  `unitsByOwner`. Used by RentListScreen to label each tenancy row with its
 *  floor/unit (and property, once there's more than one), so two tenancies
 *  — same tenant name, or just two different units — never read as the same
 *  row. */
export const floorsByOwner = (ownerId: UserId): Query<FloorDoc> =>
  query(floorsCol(), where('ownerId', '==', ownerId));

// --- units -------------------------------------------------------------

export const unitsCol = (): CollectionReference<UnitDoc> =>
  collection(firestoreDb(), 'units').withConverter(unitsConverter);

export const unitDocRef = (id: UnitId): DocumentReference<UnitDoc> => doc(unitsCol(), id);

export const unitsByOwner = (ownerId: UserId): Query<UnitDoc> =>
  query(unitsCol(), where('ownerId', '==', ownerId));

/** `ownerId` required — see `floorsByProperty`'s doc comment. */
export const unitsByProperty = (propertyId: PropertyId, ownerId: UserId): Query<UnitDoc> =>
  query(unitsCol(), where('propertyId', '==', propertyId), where('ownerId', '==', ownerId));

/**
 * Which units are currently on a given meter. "Shared" (2+ results) vs
 * "separate" (1 result) is derived by counting this query's results — never
 * a cached boolean on the meter doc. See docs/DECISIONS.md #12.
 *
 * `ownerId` required — see `floorsByProperty`'s doc comment.
 */
export const unitsByMeter = (meterId: MeterId, ownerId: UserId): Query<UnitDoc> =>
  query(unitsCol(), where('meterId', '==', meterId), where('ownerId', '==', ownerId));

// --- meters --------------------------------------------------------------

export const metersCol = (): CollectionReference<MeterDoc> =>
  collection(firestoreDb(), 'meters').withConverter(metersConverter);

export const meterDocRef = (id: MeterId): DocumentReference<MeterDoc> => doc(metersCol(), id);

export const metersByOwner = (ownerId: UserId): Query<MeterDoc> =>
  query(metersCol(), where('ownerId', '==', ownerId));

/** `ownerId` required — see `floorsByProperty`'s doc comment. */
export const metersByProperty = (propertyId: PropertyId, ownerId: UserId): Query<MeterDoc> =>
  query(metersCol(), where('propertyId', '==', propertyId), where('ownerId', '==', ownerId));

// --- meter readings (DECISIONS #25) ----------------------------------------

export const meterReadingsCol = (): CollectionReference<MeterReadingDoc> =>
  collection(firestoreDb(), 'meterReadings').withConverter(meterReadingsConverter);

export const meterReadingDocRef = (id: string): DocumentReference<MeterReadingDoc> => doc(meterReadingsCol(), id);

/** `ownerId` required — see `floorsByProperty`'s doc comment. */
export const meterReadingsByMeter = (meterId: MeterId, ownerId: UserId): Query<MeterReadingDoc> =>
  query(meterReadingsCol(), where('meterId', '==', meterId), where('ownerId', '==', ownerId));

// --- expenses --------------------------------------------------------------

export const expensesCol = (): CollectionReference<ExpenseDoc> =>
  collection(firestoreDb(), 'expenses').withConverter(expensesConverter);

export const expenseDocRef = (id: ExpenseId): DocumentReference<ExpenseDoc> => doc(expensesCol(), id);

/** Every expense an owner has logged. Single-field equality, same as
 *  `tenanciesByOwner` — date-range and category filtering happen
 *  client-side (same convention `OwnerHomeScreen` already uses to narrow
 *  `rentPeriodsByOwner` down to "this month"), so no composite index or
 *  `orderBy` is needed for this query itself. */
export const expensesByOwner = (ownerId: UserId): Query<ExpenseDoc> =>
  query(expensesCol(), where('ownerId', '==', ownerId));

// --- personal expenses (tenant's own, never owner-visible) ---------------

export const personalExpensesCol = (): CollectionReference<PersonalExpenseDoc> =>
  collection(firestoreDb(), 'personalExpenses').withConverter(personalExpensesConverter);

export const personalExpenseDocRef = (id: PersonalExpenseId): DocumentReference<PersonalExpenseDoc> =>
  doc(personalExpensesCol(), id);

/** A tenant's own personal expenses — single-field equality, same
 *  client-side-filtering convention as expensesByOwner. */
export const personalExpensesByTenant = (tenantUserId: UserId): Query<PersonalExpenseDoc> =>
  query(personalExpensesCol(), where('tenantUserId', '==', tenantUserId));

// --- repairs -----------------------------------------------------------

export const repairsCol = (): CollectionReference<RepairDoc> =>
  collection(firestoreDb(), 'repairs').withConverter(repairsConverter);

export const repairDocRef = (id: RepairId): DocumentReference<RepairDoc> => doc(repairsCol(), id);

/** Owner's Home-tab "Open issues" list — filtered client-side to
 *  status === 'open', same convention as expensesByOwner. */
export const repairsByOwner = (ownerId: UserId): Query<RepairDoc> =>
  query(repairsCol(), where('ownerId', '==', ownerId));

/** A tenant's own reported issues — mirrors tenanciesByTenant's shape. */
export const repairsByTenant = (tenantUserId: UserId): Query<RepairDoc> =>
  query(repairsCol(), where('tenantUserId', '==', tenantUserId));

// --- repair photos -------------------------------------------------------
// Storage, not Firestore — `ref()` takes a path directly (no collection()/
// doc() split), so this is flatter than the helpers above. `imageId` is
// caller-supplied (ReportIssueScreen generates one per picked asset), not
// an auto-id — Storage refs have no doc()-style id generator. Mirrored by
// storage.rules' firestore.get() ownership check on this same path shape.
export const repairPhotoRef = (repairId: RepairId, imageId: string): StorageReference =>
  ref(storageInstance(), `repairs/${repairId}/${imageId}`);

// --- batch writes --------------------------------------------------------

/** A fresh write batch over the app's one Firestore instance — the one
 *  place a screen needing an atomic multi-doc write (AddUnitScreen's
 *  unit+meter, RepairDetailScreen's repair+expense) reaches for it, same
 *  @data/refs boundary every other screen already respects. */
export const newBatch = () => writeBatch(firestoreDb());

// --- Rent I pay (docs/DECISIONS.md #20) — private to the paying user ---

const myRentalsConverter = docConverter(myRentalDocSchema);
const myRentPaymentsConverter = docConverter(myRentPaymentDocSchema);

export const myRentalsCol = (): CollectionReference<MyRentalDoc> =>
  collection(firestoreDb(), 'myRentals').withConverter(myRentalsConverter);

export const myRentalDocRef = (id: string): DocumentReference<MyRentalDoc> => doc(myRentalsCol(), id);

export const myRentalsByUser = (userId: UserId): Query<MyRentalDoc> =>
  query(myRentalsCol(), where('userId', '==', userId));

export const myRentPaymentsCol = (): CollectionReference<MyRentPaymentDoc> =>
  collection(firestoreDb(), 'myRentPayments').withConverter(myRentPaymentsConverter);

export const myRentPaymentDocRef = (id: string): DocumentReference<MyRentPaymentDoc> => doc(myRentPaymentsCol(), id);

export const myRentPaymentsByUser = (userId: UserId): Query<MyRentPaymentDoc> =>
  query(myRentPaymentsCol(), where('userId', '==', userId));

// --- tenancyDocuments (free-plan document photos, DECISIONS #22) ----------

const tenancyDocumentsConverter = docConverter(tenancyDocumentSchema);
const tenancyDocumentFilesConverter = docConverter(tenancyDocumentFileSchema);

export const tenancyDocumentsCol = (): CollectionReference<TenancyDocumentDoc> =>
  collection(firestoreDb(), 'tenancyDocuments').withConverter(tenancyDocumentsConverter);

export const tenancyDocumentRef = (id: string): DocumentReference<TenancyDocumentDoc> => doc(tenancyDocumentsCol(), id);

export const tenancyDocumentFileRef = (id: string): DocumentReference<TenancyDocumentFileDoc> =>
  doc(collection(firestoreDb(), 'tenancyDocumentFiles').withConverter(tenancyDocumentFilesConverter), id);

/** Filtered on ownerId and the tenancy. The owner's rule checks ownerId; the
 *  linked tenant's checks the tenancy (firestore.rules), so both use this. */
export const tenancyDocumentsByTenancy = (tenancyId: TenancyId, ownerId: UserId): Query<TenancyDocumentDoc> =>
  query(tenancyDocumentsCol(), where('ownerId', '==', ownerId), where('tenancyId', '==', tenancyId));

// --- public vacancy listings ("Find a home") ----------------------------------

export const vacancyListingsCol = (): CollectionReference<VacancyListingDoc> =>
  collection(firestoreDb(), 'listings').withConverter(vacancyListingsConverter);

/** One listing per unit: the doc id is the unit id. */
export const vacancyListingDocRef = (unitId: UnitId | string): DocumentReference<VacancyListingDoc> =>
  doc(vacancyListingsCol(), unitId);

/** Every listing not yet expired. Single-field range, so no composite index;
 *  city and search are filtered on the device (@domain/vacancyListing). */
export const liveVacancyListings = (today: string): Query<VacancyListingDoc> =>
  query(vacancyListingsCol(), where('expiresOn', '>=', today));

/** An owner's own listings, expired ones included (to renew). */
export const vacancyListingsByOwner = (ownerId: UserId): Query<VacancyListingDoc> =>
  query(vacancyListingsCol(), where('ownerId', '==', ownerId));

// --- notices: owner → tenants of one property (DECISIONS #28) ----------------

const noticesConverter = docConverter(noticeSchema);

export const noticesCol = (): CollectionReference<NoticeDoc> =>
  collection(firestoreDb(), 'notices').withConverter(noticesConverter);

export const noticeDocRef = (id: string): DocumentReference<NoticeDoc> => doc(noticesCol(), id);

/** One property's notices, for the owner who posted them. */
export const noticesByProperty = (propertyId: PropertyId, ownerId: UserId): Query<NoticeDoc> =>
  query(noticesCol(), where('ownerId', '==', ownerId), where('propertyId', '==', propertyId));

/** Notices sent to this tenant. Age is filtered on the device, so no index. */
export const noticesForTenant = (tenantUserId: UserId): Query<NoticeDoc> =>
  query(noticesCol(), where('tenantUserIds', 'array-contains', tenantUserId));

// --- notes: a user's own private notes (DECISIONS #29) -----------------------

const notesConverter = docConverter(noteSchema);

export const notesCol = (): CollectionReference<NoteDoc> => collection(firestoreDb(), 'notes').withConverter(notesConverter);

export const noteDocRef = (id: string): DocumentReference<NoteDoc> => doc(notesCol(), id);

/** All of this user's notes; sorted on the device (@domain/notes), so no index. */
export const notesByUser = (userId: UserId): Query<NoteDoc> => query(notesCol(), where('userId', '==', userId));
