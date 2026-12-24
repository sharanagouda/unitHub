import type { NavigatorScreenParams } from '@react-navigation/native';

export type AuthStackParamList = {
  PhoneSignIn: undefined;
};

// Identical on both roles' tab bar, so one shared type rather than two
// separately-named-but-structurally-identical ones.
// Not "More": the tab is already called that, and a nested screen of the
// same name makes React Navigation's name lookups ambiguous.
export type MoreStackParamList = {
  MoreHome: undefined;
};

// Owner-only extension of the shared More stack — a tenant must never be
// able to navigate here even by a type error, so this stays a separate
// type rather than adding TenantLinks to the shared one above.
export type OwnerMoreStackParamList = MoreStackParamList & {
  TenantLinks: undefined;
  ChangeRecovery: undefined;
  /** Attach an email + password so the account can be recovered by email. */
  AddSignInEmail: undefined;
  RedeemCode: undefined;
  // "Rent I pay" (docs/DECISIONS.md #20)
  MyRentals: undefined;
  MyRental: { rentalId: string };
  AddMyRental: { rentalId?: string } | undefined;
  RecordMyRentPayment: { rentalId: string };
};

// Tenant's own extension of the shared More stack — ChangeRecovery is
// optional for a tenant (mandatory only for an owner, via RootNavigator's
// `needsRecovery` phase), reached the same way from their own More tab.
export type TenantMoreStackParamList = MoreStackParamList & {
  ChangeRecovery: undefined;
  // SetRecoveryScreen in `becomeOwner` mode — the owner role is granted
  // only on Save, so leaving this screen undoes nothing.
  BecomeOwner: undefined;
};

// --- Owner ---------------------------------------------------------------

// Home and Units are merged into one Dashboard screen: every property —
// one or many — gets the full dashboard (stat cards, quick actions, the
// floor-grouped unit list via FloorsAccordion), with a horizontal chip row
// to switch properties when there's more than one. So this stack also
// carries every route that used to live on the now-deleted
// OwnerUnitsStackParamList. Units are rendered inline as an expandable
// accordion (see FloorsAccordion) — there is no separate Unit-list,
// Unit-detail or FloorList route. Tapping an occupied unit goes straight to
// Ledger; tapping a vacant one goes straight to AddTenant; both skip any
// intermediate detail screen.
export type OwnerHomeStackParamList = {
  Dashboard: undefined;
  RepairDetail: { repairId: string };
  AddProperty: undefined;
  AddFloor: { propertyId: string };
  AddUnit: { propertyId: string; floorId: string };
  // forceEnded: reached from an already-occupied unit's secondary "+" —
  // backfilling a past tenant there, so a move-out date is required and the
  // new tenancy is created already-ended. Absent/false from a vacant unit's
  // own row tap, where it stays optional (see AddTenantScreen.tsx).
  AddTenant: { unitId: string; forceEnded?: boolean };
  ShareVacancy: { unitId: string };
  Ledger: { tenancyId: string };
  RecordPayment: { tenancyId: string };
  MoveOut: { tenancyId: string };
  EditTenant: { tenancyId: string };
  AddRentChange: { tenancyId: string };
  // A tenancy's charges on top of rent; monthKey opens "add a one-month charge" for that month.
  TenancyCharges: { tenancyId: string; monthKey?: string };
  VoidPayment: { paymentId: string };
  // The Dashboard's "Add Repair" quick action — same AddExpenseScreen the
  // Expenses tab already registers, reached here too so logging a
  // repair-category expense doesn't require leaving the Dashboard.
  AddExpense: undefined;
  /** Post a notice to the tenants of one property (DECISIONS #28). */
  Notices: { propertyId: string };
};

export type OwnerRentStackParamList = {
  RentList: undefined;
  ExportRent: undefined;
  Ledger: { tenancyId: string };
  RecordPayment: { tenancyId: string };
  MoveOut: { tenancyId: string };
  EditTenant: { tenancyId: string };
  AddRentChange: { tenancyId: string };
  // A tenancy's charges on top of rent; monthKey opens "add a one-month charge" for that month.
  TenancyCharges: { tenancyId: string; monthKey?: string };
  VoidPayment: { paymentId: string };
};

// Owner-only — expenses are never tenant-visible, see firestore.rules.
export type OwnerExpensesStackParamList = {
  /** "Expenses | Issues"; `section` opens it on one of them (Home's "See all" opens Issues). */
  ExpenseList: { section?: 'expenses' | 'issues' } | undefined;
  AddExpense: undefined;
  RepairDetail: { repairId: string };
};

export type OwnerTabParamList = {
  Home: NavigatorScreenParams<OwnerHomeStackParamList>;
  Rent: NavigatorScreenParams<OwnerRentStackParamList>;
  Expenses: NavigatorScreenParams<OwnerExpensesStackParamList>;
  More: NavigatorScreenParams<OwnerMoreStackParamList>;
};

// --- Tenant ----------------------------------------------------------------

// Ledger lives here again — there's no Rent tab to defer to anymore; Home
// already shows a card per tenancy with its own "View rent" action.
export type TenantHomeStackParamList = {
  TenantHome: undefined;
  Ledger: { tenancyId: string };
  RedeemCode: undefined;
  /** The documents the owner added, read-only (DECISIONS #28). */
  TenantDocuments: { tenancyId: string; ownerId: string };
};

export type TenantIssuesStackParamList = {
  IssueList: undefined;
  ReportIssue: { tenancyId: string };
  RepairDetail: { repairId: string };
};

// Tenant-only — the tenant's own personal spending, never owner-visible.
// Mirrors OwnerExpensesStackParamList's shape but a completely separate
// feature/collection, see src/data/schemas/personalExpense.ts.
export type TenantExpensesStackParamList = {
  /** "Expenses | Notes"; `section` opens it on one of them (DECISIONS #29). */
  ExpenseList: { section?: 'expenses' | 'notes' } | undefined;
  AddExpense: undefined;
  /** No noteId: a new note. */
  EditNote: { noteId?: string };
};

/** "Find a home" — vacant houses owners listed (@domain/vacancyListing). */
export type TenantFindHomeStackParamList = {
  FindHomeList: undefined;
  FindHomeDetail: { listingId: string; title: string };
};

export type TenantTabParamList = {
  Home: NavigatorScreenParams<TenantHomeStackParamList>;
  Issues: NavigatorScreenParams<TenantIssuesStackParamList>;
  Expenses: NavigatorScreenParams<TenantExpensesStackParamList>;
  FindHome: NavigatorScreenParams<TenantFindHomeStackParamList>;
  More: NavigatorScreenParams<TenantMoreStackParamList>;
};
