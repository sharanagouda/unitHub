# Decisions the PRD left open

The PRD describes the rent ledger as screens, not rules. These are the choices
the code now makes explicit. Each is a field on the tenancy, so it can be
changed per tenant rather than being baked into the schema.

## 1. Rent cycle — `Tenancy.cycle`

PRD §11 says "must not assume everyone joined on the 1st", but its own ledger
table is keyed by calendar month (Mar, Apr, May) while §10 collects a separate
due-day. Those are different models, so both are implemented:

- **`calendar-month`** (default) — periods are Jan 1–31, Feb 1–28, … regardless
  of move-in. `dueDay` is a day within the month, clamped for short months
  (a due day of 31 becomes 28 in February). Matches the PRD's ledger table.
- **`anniversary`** — periods run move-in-day to move-in-day (12 Mar – 11 Apr).
  Rent falls due at the start of its own period; a separate `dueDay` would
  contradict the cycle, so it is ignored.

## 2. Proration — `Tenancy.proration`

- **`full-month`** (default) — a partial first or last month is billed in full.
  This is what §10's worked example implies: moved in 12 March, expected
  ₹18,000, paid ₹10,000, outstanding ₹8,000.
- **`prorated`** — `rent × occupiedDays / daysInPeriod`.

The PRD never states which it intends; §10 only implies it. **Confirm with real
owners before defaulting.** In practice Indian landlords split roughly evenly,
and getting it wrong is the kind of thing that loses trust in month one.

## 3. Rent changes over time — `Tenancy.rentRevisions[]`

There is no single `rentPaise` on a tenancy. A 10% annual hike is standard, and
a scalar field would silently rewrite history. Each `RentPeriod` snapshots the
rent in force when it was generated; revisions never recompute closed periods.

## 4. Payments allocate, they do not name a month

PRD §40's payment record carries a single `rentMonth`, which cannot express
§12's own cases. A payment instead carries `allocations: [{rentPeriodId,
amountPaise}]`, and the unallocated remainder is tenancy credit. That one change
makes all four cases fall out of the same code path:

| §12 case | representation |
|---|---|
| partial payment | one allocation smaller than the period's pending |
| multiple payments | separate payments, each allocating to the same period |
| lump sum | one payment, allocations across several periods |
| overpayment | allocations plus a non-zero unallocated remainder |

Carrying credit into the next month is `applyCredit()` — a deliberate, auditable
owner action, never an invisible side effect of recording a payment.

## 5. Periods are generated lazily and deterministically

`generateRentPeriods(tenancy, asOf)` is pure, and a period's ID is derived from
the tenancy and its start date. Regenerating is therefore an idempotent upsert
rather than a source of duplicates — which is why periods can be materialised on
read instead of by a scheduled function that can silently stop firing.

## 6. Money is integer paise

₹18,000 is `1_800_000`. A ledger that accumulates float error produces balances
that never reconcile. `Paise` is a branded type, so a raw number cannot be
passed where money is expected.

## 7. Dates are calendar values, not instants

A due date of "5 October" is the 5th of October regardless of device timezone.
All rent logic runs on `CalendarDate` ("YYYY-MM-DD") strings; conversion from a
real instant happens once, at the boundary, in IST. India observes no DST, so
Asia/Kolkata is a fixed UTC+05:30 and the conversion needs no timezone database.

## 8. Tenant invite tokens live on the tenancy document

docs/tenant-claim.md specifies a token with a 7-day expiry and a 30-day
recycled-number safety window, but not where the token lives or how a client
gets it. `functions/`'s two callables make that concrete:

- **`createTenantInvite`** (owner-only) mints the token (`crypto.randomBytes`,
  base64url) and writes it straight onto the tenancy doc as `inviteToken` +
  `inviteSentAt`, rather than a separate `invites` collection — one document,
  no join, matching the "every root document is self-contained" principle
  `firestore.rules`'s own comment states. It returns the token to the owner's
  client, which shares it however it likes (OS share sheet); there is no SMS
  provider in this app, deliberately — sending the text is the phone's job,
  not the backend's.
- **`claimTenantInvite`** is the only thing that ever reads that token. A
  tenancy younger than 30 days can be claimed by phone match alone — no link
  needed; older than that, the token is mandatory (see
  `functions/src/logic/claimTenantInvite.ts`, which is the one place this
  whole decision tree is testable without an emulator).
- Three more `Tenancy`-doc-only fields fell out of this: `createdAt` (what the
  30-day window counts from) and `inviteToken` / `inviteSentAt`, alongside the
  pre-existing `claimedAt`. None affect rent math, so — like `claimedAt` —
  none live on the domain `Tenancy` type; see `src/data/schemas/tenancy.ts`.

## 9. A bare sign-in always becomes an owner

**Superseded by #14** — phone OTP no longer runs by default, so "always
becomes an owner" is no longer true; a bare sign-in now asks which role
explicitly. Left in place for the reasoning behind invite-claim priority,
which #14 still relies on unchanged.

docs/tenant-claim.md establishes that there's no tenant signup, only owner
self-serve and invite claiming — but not what happens when someone opens the
app and signs in with no invite link in hand. Decided: they become an owner.
`useAuthBootstrap` (`src/lib/useAuthBootstrap.ts`) creates `users/{uid}` with
`roles: ['owner']` right after phone OTP verifies, *unless* a deep link
captured an invite first (`usePendingInviteStore`), in which case the invite
always wins and `claimTenantInvite` runs instead — regardless of whether the
caller already has a user doc, which is what makes "owner who is also a
tenant" just work without special-casing it.

One consequence: tenant-claim.md's "No rental linked yet" empty state is
reachable only when a captured invite's `claimTenantInvite` call itself
fails (expired/invalid token, phone mismatch) — a bare sign-in can no longer
land there, since it now always gets the owner role. `AppNavigator` still
renders that copy for the (now closer to unreachable) zero-roles case.

Deep linking is wired on iOS: `Info.plist` registers the `unithub` URL
scheme and `AppDelegate.swift` forwards `application(_:open:options:)` to
`RCTLinkingManager`, so a tapped `unithub://invite?...` link reaches
`useDeepLinkInvite`. The sign-in screen then shows an "Invite received"
notice, and after a successful claim the app opens the tenant view first
(`justClaimed` in `src/lib/pendingInvite.ts`), even if that phone already
had the owner role. Android's `AndroidManifest.xml` intent-filter is still
to do.

## 10. A moved-out tenant's read access actually expires now

docs/tenant-claim.md already described the intent — "Tenant moves out →
Read-only access retained ~12 months — they need old receipts for HRA
claims" — but `firestore.rules` never enforced it: `isTenantOf` was a bare
`tenantUserId == uid()` match with no time bound, so an ended tenancy's
access was in practice indefinite, not 12 months. Confirmed with the user
when building the ledger screen: keep the 12-month retention, but make it
real.

`accessExpiresAt: Timestamp | null` is now denormalized onto `TenancyDoc`,
`RentPeriodDoc` and `PaymentDoc` (null while active), the same way
`ownerId`/`tenantUserId` already are — so `isTenantOf()` can check it with a
plain field comparison, never a `get()` on the parent tenancy:

```
function isTenantOf(data) {
  return signedIn() && data.tenantUserId == uid()
    && (data.get('accessExpiresAt', null) == null
        || request.time < data.get('accessExpiresAt', null));
}
```

**Nothing sets this field to a non-null value yet.** There is no "end a
tenancy" action anywhere in the app — that's deferred CRUD, same as "add
tenant" and "record payment". Whatever eventually implements it must, in one
write: set the tenancy's `status` to `'ended'` and `accessExpiresAt` to
`moveOutDate + 365 days`, *and* backfill the same `accessExpiresAt` onto
every one of that tenancy's existing `rentPeriods`/`rentPayments` docs — a
tenancy-level change that doesn't also touch its children would leave them
readable (or unreadable) out of sync with the parent. `tests/rules/
firestore.test.ts`'s "tenant access expiry" block is the executable spec for
this — active / ended-within-window / ended-past-window / owner-is-never-
limited — any future implementation should keep passing it unmodified.

## 11. Export and receipts go through the OS share sheet, not a real file

"Export history as Excel" and "receipt for the month" both resolve to a
string (`src/domain/export/csv.ts`, `src/domain/export/statement.ts`) handed
to React Native's built-in `Share.share()` — not a written `.xlsx`/PDF file.
Confirmed with the user rather than assumed: this checkout has never run
`pod install` (no `Podfile.lock`), so a new native dependency
(`react-native-share`, a PDF generator) can't be linking-verified here, and
that's exactly the kind of failure that only surfaces later, on a real
device. `Share.share` is a core RN API — zero new dependencies, fully
testable now (`LedgerScreen.test.tsx` spies on it directly).

The CSV is plain decimal rupees, not `formatINR`'s grouped `₹` string — a
spreadsheet needs to parse that column as a number once the recipient saves
the shared text as a `.csv`. The per-period statement deliberately never
includes anything receipt-number-shaped (`UH-YYYYMMDD-NNN` from PRD §40);
#13's receipt-numbering question is still open, and a statement that looked
officially numbered would misrepresent that as settled (see #13's receipt-
numbering bullet, below).

Revisit this once real `.xlsx`/PDF output actually matters — on a device,
where `pod install`/a Gradle build can confirm a new library links at all.

## 12. Property / Floor / Unit / Meter are flat root collections

`firestore.rules` had a pre-existing but never-built-on nested scaffold:
`properties/{propertyId}/floors/{floorId}` and `.../units/{unitId}`, each
using a `get()` lookup on the parent property to check ownership — which
contradicts this file's own stated principle ("every root document carries
ownerId... so a rule never needs a get() lookup"). Nothing anywhere
referenced that nested shape — no code, no tests — so there was nothing to
migrate. Flattened `floors` and `units` into root collections carrying
their own `ownerId` (and `propertyId`), consistent with how
`tenancies`/`rentPeriods`/`rentPayments` actually got built, and added a new
root `meters` collection the same way. `properties/{propertyId}/summaries/
{periodKey}` (Cloud-Function-only, `allow write: if false`) stays nested —
a deliberately different, low-frequency-read, server-written pattern,
untouched by this change. Caught in passing: the old `properties` rule was
`allow read, write: if ...` — Firestore's `write` bundles create+update+
**delete**, silently permitting a hard delete that contradicts this
codebase's own "archive, never delete" philosophy (already applied to
tenancies/payments/repairs). Split into `read, create, update` + an explicit
`delete: if false`, same as the three new collections.

Like `UserDoc`, `PropertyDoc`/`FloorDoc`/`UnitDoc`/`MeterDoc` are bare zod
schemas with no parallel `@domain` interface — nothing in `@domain`
computes over the whole object the way `computeLedger`/`generateRentPeriods`
compute over `Tenancy`/`RentPeriod`/`Payment`.

A `Unit` optionally links to one `Meter` (`Unit.meterId: MeterId | null`),
identified by its RR number — the electricity board's own reference number
for the connection. Whether a meter is "separate" (one unit) or "shared"
(2+ units) is **derived by counting `unitsByMeter(meterId)`'s results**,
never a cached boolean on the `Meter` doc — the same reasoning
`RentPeriod.status`/`paidPaise` already apply (a cache of `computeLedger`,
never the source of truth), just a layer earlier: don't even introduce the
cache here.

`@domain/meter.ts`'s `splitMeterBillAcrossUnits(totalPaise, unitIds)` is the
pure math for splitting a shared meter's bill: as even as integer paise
allows, with `totalPaise % unitIds.length` extra paise going one each to
the earliest units in the caller's stable order. `sum(shares) ===
totalPaise` always — no paisa dropped, no float, matching `@domain/money`'s
rule for every other money computation in this app.

**Explicitly still deferred, same item as #13's "Non-rent charges" bullet:**
this change does not wire a meter's split bill into
`RentPeriod.lineItems[]`. Nothing calls `splitMeterBillAcrossUnits` yet, no
owner-facing screen creates a Property/Floor/Unit/Meter, and there is no
Cloud Function here — this pass is data layer only (schemas, converters,
refs, rules, and the pure split function), each with its own tests.

## 13. Still open — decide before the schema hardens

- **PG / multiple occupants.** PRD Rule 1 says one active tenancy per unit; §54
  says support PG-style rooms. Those conflict. Either PG is out of scope, or
  `Tenancy` needs `occupants[]` with per-occupant rent shares.
- **Non-rent charges.** `RentPeriod.lineItems[]` exists and is wired into
  `expectedPaise`, but nothing writes to it yet. Sub-metered electricity is the
  messiest line in the notebook UnitHub is replacing — worth pulling into V1.
  `Property`/`Floor`/`Unit`/`Meter` and `@domain/meter.ts`'s
  `splitMeterBillAcrossUnits` (#12) are the data model and the pure math this
  needs; turning a meter reading into a `lineItem` on the right tenant's
  `RentPeriod` is the remaining, still-unbuilt step.
- **Deposit deductions at move-out.** §60 allows only a full return; partial
  deduction for damages or unpaid rent is the common case.
- ~~**Receipt numbering scope.**~~ Decided in #19: per tenancy, by month.
- **Resetting a claim when the tenant's number changes.** docs/tenant-claim.md's
  edge-case table calls for the owner to update `tenantPhone` and clear
  `tenantUserId` for re-claim, but `firestore.rules`' tenancy update rule
  requires `tenantUserId` to stay `unchanged()` — an owner cannot actually do
  this yet. It needs a third callable (parallel to `claimTenantInvite`, not a
  direct client write) rather than a rules change, to keep every
  `tenantUserId` mutation server-controlled.

## 14. Phone verification replaced by anonymous sign-in + linking codes, for now

Real SMS delivery needs Blaze (Firebase gates phone verification behind
reCAPTCHA Enterprise), and Cloud Functions need Blaze regardless — so this
doesn't avoid Blaze, it avoids the SMS-specific cost/DLT hassle on top of it
until there are real users to justify turning it on. Every sign-in is now
anonymous (`signInAnonymously`, free, no Blaze) and picks a role explicitly
(`RoleSelectScreen`/`useAuthBootstrap`'s `needsRole` phase/`chooseRole`).
A tenant links to a unit with a short code (`createLinkCode`/
`redeemLinkCode`) instead of a phone match — same transaction shape and
"one active owner at a time" rule as the old `claimTenantInvite`, just
keyed by a random code on the tenancy doc instead of a verified
`phone_number` claim. `becomeOwner` is the symmetric grant for a tenant who
also wants to list a property, mirroring `redeemLinkCode`'s
`arrayUnion('tenant')`.

Explicitly accepted tradeoff at the time: an anonymous account had no
recovery if the device/app data was lost (no durable credential to
re-verify, unlike a phone number). Fixed for both roles by #15 below — this
paragraph is kept for the historical reasoning, not as a current gap. A
linking code still only proves "whoever has the code", not a real-world
identity, mitigated by short validity (48h), ~30 bits of random entropy,
and single-use (cleared on redemption).

`PhoneSignInScreen`/`AuthNavigator`/`createTenantInvite`/`claimTenantInvite`
are kept, not deleted — dormant until phone verification is reactivated
(e.g. an opt-in "secure my account" step once on Blaze). `UserDoc.phone`
and `TenancyDoc.tenantPhone` stay as plain, unverified contact fields
either way (tap-to-call/share still works off them).

`devSignInAsSeed` (emulator-only, gated server-side by `FUNCTIONS_EMULATOR`,
not by anything a caller can claim) lets local testing "become" one of
`scripts/seed-emulator.mjs`'s fixed-uid demo accounts, since anonymous
sign-in otherwise has no way to reach a specific uid. `e2e/`'s Maestro
flows have since been rewritten for this flow (`01-auth-validation.yaml`
through `05-invite-claim.yaml`, plus `devSignIn.yaml`/`signOut.yaml`); the
old phone-OTP flows (`login.yaml`, `fetchOtp.js`,
`06-phone-otp-same-screen.yaml`) were removed.

## 15. Account recovery (phone + PIN) for anonymous accounts, and re-link backfill

Decision #14 accepted "no recovery" as a tradeoff for anonymous sign-in.
That's fine for a tenant (an owner can always re-link them with a new
code), but an **owner** has no higher authority to vouch for them the same
way — losing their device would permanently orphan every property/unit/
tenancy/payment they'd ever entered. Fix: every owner sets a phone number +
6-digit PIN right after choosing the owner role, mandatory and not
skippable (`SetRecoveryScreen`, triggered by `useAuthBootstrap`'s new
`needsRecovery` phase, which is evaluated live off the same user-doc
listener — so it also interrupts a *tenant* mid-session the moment they
call `becomeOwner()`, since that flips `roles` to include `'owner'` with no
recovery set yet). Losing the device later means a fresh anonymous sign-in
can enter that same phone+PIN on `RecoverAccountScreen` (reached from
`RoleSelectScreen`'s "Already have an owner account?" link) to get a
`signInWithCustomToken` back into the *original* uid — still no SMS, no
Blaze.

Security shape: the phone narrows the search space but isn't treated as
secret; the PIN is the actual secret, scrypt-hashed
(`functions/src/lib/pin.ts`, `node:crypto`, no new dependency) with a
per-credential salt and `timingSafeEqual` comparison. `recoverAccount`
locks out after 5 wrong PINs for 15 minutes (`recoveryAttempts`/
`recoveryLockedUntil` on the user doc) since a 6-digit PIN is far weaker
than a `linkCode`'s ~30 bits and, unlike a code, never expires. Every
failure path — phone not found, wrong PIN, locked out — surfaces the same
generic "Phone number or PIN is incorrect" message where it matters, to
avoid leaking whether a given phone is even registered. `setRecoveryCredential`/
`recoverAccount`/the five `recovery*` fields on `UserDoc` are never written
by the client directly — only through these two callables, same
Admin-SDK-only pattern as every other sensitive write in this app.
Tenants can opt into the same screen — it's not mandatory for them, but
"Account recovery" is exposed in **More** for both roles (`SetRecoveryScreen`
self-adapts: "Secure your account" copy + Cancel-less when reached via the
mandatory bootstrap path, "Update your recovery PIN" copy + a Cancel button
that calls `navigation.goBack()` when reached from More).

Building this also surfaced that the existing `redeemLinkCode` only
supported a *first-time* claim — re-running the same shape for a tenant who
lost their device and gets a new code from their owner was blocked by an
"already claimed" check. Relaxed `createLinkCode`/`redeemLinkCode` to allow
re-linking an already-claimed tenancy, with the callable backfilling
`tenantUserId` onto that tenancy's existing `rentPeriods`/`rentPayments` in
a post-transaction `batch()` (same precedent as `endTenancy.ts`'s
`accessExpiresAt` backfill — unbounded document count, so it can't live
inside the atomic transaction itself) so the recovered tenant's rent
history and receipts return. This step was caught missing its most
important piece during review: `personalExpenses` has no `ownerId` field
and no owner-read path at all (a deliberate boundary — an owner was never
meant to see a tenant's personal expense log), which means the owner-mediated
re-link can't reach it through any rules-respecting read — but the Admin
SDK bypasses rules entirely, so `redeemLinkCode.ts` also explicitly queries
and reassigns the old uid's `personalExpenses` docs to the new uid before
that data would otherwise be silently orphaned.

### Smaller fixes bundled into the same pass
- `jest.config.js`'s `app` project `testMatch` never included
  `src/navigation/**/*.test.tsx` — zero prior coverage for
  `RootNavigator`/`AppNavigator`/`OwnerTabs`/`TenantTabs` went undetected
  for this reason. Fixed.
- Android hardware back button now confirms before exiting
  (`BackExitHandler.tsx` + `navigationRef`), rather than silently closing
  the app from the Home tab's root.
- A global, real-connectivity `NetworkStatusBanner`
  (`@react-native-community/netinfo`) complements the existing per-screen,
  Firestore-`fromCache`-driven `OfflineBanner` — the two answer different
  questions ("is the device online at all" vs. "is this screen's data
  possibly stale").
- App version now reads from `package.json` and shows in `MoreScreen`'s
  footer, instead of being absent.
- Both native launch screens (`ios/UnitHub/LaunchScreen.storyboard`,
  Android `colors.xml`/`styles.xml`) now use the brand's primary color
  (`#079568`, matching `theme.colors.primary`) instead of defaulting to
  white/the unedited Xcode template — removes a visible flash before the
  JS-rendered `SplashScreen.tsx` takes over.

## 16. Account deletion (App Store guideline 5.1.1(v))

"Delete account" in More calls the `deleteAccount` callable
(`functions/src/deleteAccount.ts`; the pure rules are in
`functions/src/logic/deleteAccount.ts`). Decided with the user:

- **Owner:** everything they own is deleted outright — every root
  collection carrying `ownerId` (properties + their `summaries`, floors,
  units, meters, tenancies, rent periods/payments, audit events, expenses,
  repairs, listings) and the matching Storage photos. Their tenants lose
  that rent history in the app; the confirm dialog says so. This
  deliberately overrides the "archive, never delete" rule used everywhere
  else — that rule protects records from a stray client edit, not from the
  account holder's own deletion request.
- **Tenant:** their own data is deleted (user doc, personal expenses,
  issues they reported), and they're unlinked (`tenantUserId: null`) from
  the owner's tenancy/rent records, which stay — those are the owner's
  books. Exception: a reported issue the owner already booked an expense
  against is only unlinked, not deleted, so the owner's expense never
  points at nothing.
- A dual-role user gets both, owner first.

Data goes first and the Auth user last, so a failure part-way is safely
retried by the same still-signed-in user. The client then signs out, and
`useAuthUser` starts a fresh anonymous session (→ role choice).

## 17. Account deletion on the free plan — client-side, behind a flag

Google Play requires in-app account deletion, but the free (Spark) plan has
no Cloud Functions, so #16's `deleteAccount` callable can't run. In
free-plan mode (`src/lib/plan.ts`) "Delete account" instead calls
`src/lib/selfDeleteAccount.ts`, which:

1. sets `deletionRequested: true` on the user's own doc;
2. hard-deletes every doc the owner owns (same collections as #16) plus
   their personal expenses, in ≤400-write batches;
3. deletes the user doc last, then the Auth user, then signs out.

`firestore.rules` allows those owner hard deletes **only** once the flag is
set (`ownerDeletingAccount()`, one `get()` on the user doc — billed, but
only on deletes). Without the flag, every "archive, never delete" rule
still holds, so a stray or buggy client delete is still refused; payments
stay non-updatable either way. `tests/rules/firestore.test.ts`'s
"self-service account deletion" block is the executable spec.

Limits, accepted for free-plan mode: an anonymous login can't
re-authenticate, so if Firebase demands a recent sign-in the Auth user is
left behind (it holds no data or personal details once step 2 has run);
and property `summaries` (server-written, never created on the free plan)
aren't touched.

## 18. Rent collected after the month (arrears) or in advance — `UserDoc.rentCollection`

Many owners collect a month's rent after it ends: November's rent is paid in
December. The Rent list and Home stat showed the *current* month, so in
December they reported "December pending" when the owner was actually chasing
November.

- **`arrears`** (default, also when the field is unset) — the month being
  collected is the previous calendar month.
- **`advance`** — the month being collected is the current month.

It is an owner-wide setting (More → "Rent collected"), not per tenancy, and it
only changes *which period* the Rent list, its filters, and Home's "{Month}
Rent" card look at (`collectingPeriodKey` in `src/domain/rent/collection.ts`).
Periods, due dates and the Ledger are unchanged. Tenants can't read the
owner's user doc, so the tenant home uses the default (arrears).

## 19. Rent receipt format and numbering

The Ledger's share button produces the standard Indian house-rent receipt
owners already hand out (and tenants submit for HRA): "Received sum of INR
Rs.7000 from … towards the rent of property located at … for the period from
… to …", signed "(Landlord)". Built by `formatRentReceiptHtml`
(`src/domain/export/invoice.ts`).

- **Receipt No** is the period's position within its tenancy (1 = first
  month). It needs no counter or transaction, and re-sharing a month always
  gives the same number, because periods are keyed by month and never
  renumbered. It is not unique across tenancies.
- **Date** is the latest non-voided payment towards that month (the day the
  money was received), or the generation date if there is none.
- **Amount** is what was actually paid towards that month, not the expected rent.
- **"Provisional"** is printed when the month is only partly paid, or when the
  receipt is dated before the period ends.
- No receipt is produced for a month with nothing paid.

## 20. "Rent I pay" — owners who are also tenants elsewhere

An owner can also be renting a place themselves. The linked tenant role
("I'm also a tenant" + an invite code from the landlord) needs Cloud
Functions and a landlord on UnitHub, so it's unavailable on the free plan.
Instead, More → **Rent I pay** is a private tracker on the payer's side:

- `myRentals` — landlord name, optional phone and PAN, address, monthly rent,
  start date, due day, optional move-out date.
- `myRentPayments` — amount, date, method and note, for one month
  (`monthKey`) of one rental.

Both carry `userId`; firestore.rules lets only that user read or write them.
They're deleted with the account. Months are calendar months, billed in
full; status comes from `myRentMonths` (`src/domain/rent/myRent.ts`).
Receipts reuse the standard rent-receipt layout (#19): the payer's own name
as the tenant, the landlord's name and PAN, and the receipt number as the
month's position in the rental.

## 21. Move-out and voiding a payment on the free plan

Without Cloud Functions, an owner couldn't end a tenancy (rent kept
accruing after a tenant left) or correct a mistyped payment. On the free
plan the client now makes the same writes as the `endTenancy` /
`voidPayment` callables (`src/lib/freePlanActions.ts`), with the same
checks. firestore.rules keeps payments' amounts and allocations immutable
and allows only:

- voiding, once: `voided: true` plus a non-empty `voidReason` and
  `voidedBy == caller`, and nothing else changed;
- stamping `accessExpiresAt` when the tenancy ends.

No audit event is written on the free plan: `auditEvents` stay server-only
so the owner can't fabricate one. The void fields on the payment itself
record who voided it, when and why.

Rent-period updates now also require the existing doc to be the caller's
(`ownsExisting()`), closing a hole where any signed-in user could rewrite
another owner's period into their own account.

## 22. Tenant documents as compressed photos in Firestore

Owners collect the tenant's ID proof, agreement and similar papers and want
them in the app, with preview, download and share. The free plan has no
Cloud Storage, so each document is a photo shrunk on the device (long edge
≤ 1400 px, JPEG quality 0.5) and stored as base64 in Firestore. The app
re-compresses anything whose base64 is over 540,000 characters (~400 KB)
and refuses what still doesn't fit. firestore.rules keeps a looser hard cap
of 950,000 characters (~700 KB, under Firestore's 1 MiB doc limit), so
photos saved under the earlier limit stay valid. A PDF or multi-page paper
is added as one photo per page. There is a limit of 10 documents per
tenancy. The tighter limits keep photos from filling the free plan's 1 GB
of Firestore storage: at ~300 KB each, that is room for about 3,000.

Each document is two docs with the same id:

- `tenancyDocuments` holds the metadata (label, size, createdAt). This is
  what the list subscribes to.
- `tenancyDocumentFiles` holds the image. It is read only when the document
  is opened, so the list never downloads the images.

Both are owner-only. The tenant can't see them. They can be created only on
the owner's own *active* tenancy, can never be edited, and can be deleted at
any time.

Unlike rent records, the documents are not archived. They are deleted when
the tenant moves out, both by `endTenancyDirect` and by the `endTenancy`
callable. The deletion runs after the tenancy write, so a failure never
blocks the move-out. Account deletion also sweeps both collections.

## 23. Crash reporting with Firebase Crashlytics

Crashlytics is free on the Spark plan, so it was added before launch, to see
crashes on real phones.

- **Scope:** release builds only. `firebase.json` sets
  `crashlytics_debug_enabled: false`, and `src/lib/crashReporting.ts`
  does nothing under `__DEV__`.
- **What it captures:**
  - native crashes and uncaught JS errors, automatically;
  - render errors, through a root `ErrorBoundary`, which also shows a "Something
    went wrong" screen instead of a blank one;
  - handled-but-unexpected failures, as non-fatal reports through
    `reportError`. These are: documents that fail their schema, and receipt,
    Excel and share-sheet failures.
- **Privacy:** reports carry only the Firebase uid, which is random, so one
  user's crashes can be grouped. They never carry a name, email, phone, PAN or
  rent data, and `reportError` contexts are fixed strings. The privacy policy
  and the Data safety answers declare crash logs and diagnostics.

## 24. Tenant sign-up and invite codes on the free plan

Tenant linking used to need two callables, `createLinkCode` and
`redeemLinkCode`, so release builds on the free plan hid "I'm a Tenant" and
"Tenant invite codes". Both now work without Cloud Functions.

- **Sign-up:** "I'm a Tenant" creates an email + password account (the same
  form owners use, `createTenant` mode) and writes `roles: ['tenant']`.
- **Codes:** the owner's client writes `linkCodes/{code}` →
  `{ownerId, tenancyId, expiresAt}` and stamps the code on the tenancy, in one
  batch. Codes are 8 characters (not the callable's 6), valid 48 hours. The
  rules allow fetching a code by its exact value but never listing them,
  because there's no server-side rate limit.
- **Redeeming:** one batch sets `tenantUserId` on the tenancy and deletes the
  code doc. The rules check that the code on the tenancy exists, points at
  that tenancy, hasn't expired, and is gone after the batch, so each code links
  one account. Re-linking a new account after a lost one works the same way.
- **Afterwards:** the tenant adds `'tenant'` to their own roles, then stamps their uid on the tenancy's
  existing rent periods and payments. The rules allow that read and that
  single-field update only for the tenancy's current, linked tenant.
- **Owner and tenant on one account:** e.g. renting out a house back home
  while renting a flat in the city. A client may add `'owner'` or `'tenant'`
  to its own roles, never remove one; roles only choose which tabs show, since
  every rule checks `ownerId` or `tenantUserId` on the data itself. Owners
  redeem a code from More → "I'm also a tenant somewhere"; tenants tap More →
  "I also rent out a property". More then shows a "View as Owner | Tenant"
  switch, and owner-only settings (PAN, rent collected) follow the view.
- **One current rental:** a tenant can't be the active tenant of two owners,
  so Home offers "Link your new rental" only once the current one has ended.
- **Still callable-only:** PIN recovery, hidden on the free plan.

## 25. Electricity readings

- **What:** the owner enters each month's meter reading on the tenancy's
  ledger. Each pair of consecutive readings is one bill: units used × the
  price per unit entered with the later reading (prefilled from the last one).
- **Shared meters:** the bill is split equally across the *active* units on
  that meter (`splitMeterBillAcrossUnits`, stable by unit id), and the ledger
  shows this unit's share. A vacant unit still counts — its share is the
  owner's to absorb; splitting by occupancy would change every tenant's share
  when someone moves out mid-month.
- **Data:** `meterReadings` docs {ownerId, meterId, date, reading, ratePaise}.
  Owner-only like meters; tenants never read them, they get the shared bill
  text. Readings are never edited: a mistyped one is deleted and re-entered,
  so a bill always matches the two readings it shows.
- **Meter replaced:** a reading lower than the last asks first, and then no
  bill is guessed for that month.
- **Not (yet):** adding the amount to the rent month as a charge, or slab
  tariffs — one flat rate per reading.

## 26. App languages

- **Where the text lives:** one JSON file per language in `src/i18n/`
  (`en.json` plus 20 more: Hindi, Kannada, Telugu, Tamil, Malayalam,
  Marathi, Bengali, Gujarati, Punjabi, Odia, Urdu, Spanish, French,
  Portuguese, German, Russian, Indonesian, Simplified Chinese, Japanese,
  Arabic),
  flat keys like `"more.signOut"`. `en.json` holds every key; a key missing
  from another file falls back to English, never a blank. `{name}`
  placeholders are filled by `t(key, { name })`. A test checks every file
  uses only English's keys, with the same placeholders.
- **Choosing:** More → Language, each shown in its own script, in two
  sideways-scrolling rows (currency uses three). Stored per
  device in MMKV (`unithub.language`), like the theme; unset is English.
- **No library:** a few lines in `src/i18n/index.ts` instead of i18next —
  no native code, nothing to rebuild, and plural rules aren't needed yet.
- **Scope:** every screen reachable in the free-plan build. Dates, month
  names and anything shared outside the app (WhatsApp messages, receipts,
  Excel exports) stay in English — receipts are shown to employers and tax
  officers. `{cur}` in any string is filled with the chosen currency symbol
  (see 27).
- **Right-to-left:** Urdu and Arabic flip the whole layout through
  `I18nManager.forceRTL`, which is only read when the process starts.
  Choosing one offers "Restart now": on Android a small native module
  (`AppRestartModule`) relaunches the process, because
  `BackHandler.exitApp()` leaves it alive and the old direction stays.
  Elsewhere the user reopens the app. App.tsx re-syncs the direction on
  every launch. `NavigationContainer` gets `direction` explicitly (React
  Navigation defaults it to `ltr`), so native headers flip too. Layouts are
  flexbox, so they mirror on their own; the back arrow icon is mirrored.
- **First launch:** the phone's language picks the app language
  (`src/i18n/deviceLocale.ts`) until the user chooses. The currency is ₹
  for everyone (see 27). The Welcome screen shows the language picker
  before sign-up.
- **Review:** the translations were written without a native speaker.
  An ⓘ next to Language (non-English only) says so and opens a pre-filled
  email to support for corrections; fix them in the language's JSON.

## 27. One display currency per device

- **Choice:** More → Currency (MMKV `unithub.currency`), default INR. It
  sets the symbol, digit grouping (lakh for INR/NPR/BDT, thousands
  otherwise) and decimals everywhere: screens, reminders, receipts, exports.
- **₹ by default, not from the phone (1.0.2):** the launch is for India
  first, and a phone set to "English (UK)" in India opened in £. So the
  region no longer picks the currency (`currencyForLocale` is kept for a
  later global launch), and a currency an older build took from the region
  is reset to ₹ unless the person picked it.
- **Follows an Indian language:** picking Hindi, Kannada, Tamil or another
  Indian language switches to ₹ (`currencyForLanguage`), until the person
  picks a currency themselves (`unithub.currencyChosen`); then a language
  change never touches it. Bengali keeps ৳ and Tamil keeps LKR/SGD/MYR,
  where those languages are also at home.
- **Not per property:** the dashboard, rent list, budgets and exports add
  amounts across properties. Mixed currencies would need exchange rates,
  which a free, offline-first app can't keep current. Owners with homes in
  two countries are rare enough to wait.
- **Storage unchanged:** amounts stay integer hundredths (`Paise`).
  Changing the currency relabels; it never converts. Zero-decimal
  currencies (JPY, KRW, IDR) hide the fraction; three-decimal ones (KWD,
  BHD, OMR) are left out because hundredths can't hold them.
- **Receipts:** non-INR receipts print the ISO code (`USD 1,200`) and drop
  the PAN line, which is Indian-only. Currencies with right-to-left symbols
  show their ISO code.
- **Still India-specific:** the +91 phone prefix and 10-digit check, PAN,
  UPI, HRA wording and the April–March financial year.

## 28. Notices to tenants, and tenants seeing their documents

Tenants had little reason to open the app between rent days. Two additions
give them one, both within the free plan (no Functions, no Storage):

- **Notices.** An owner posts a short note (≤ 300 characters) to a
  property from the Dashboard's "+ Post Notice". It goes to the linked
  tenants of that property's active tenancies — all of them by default; with
  two or more, the owner can untick some or use "All tenants" to tick or
  clear everyone. The rule caps `tenantUserIds` at 1–1,000 (about 30 KB of
  uids, far under the 1 MiB doc limit). It shows on their Home for
  30 days (at most 5, newest first). `notices/{id}` stores
  `tenantUserIds`, fixed at posting, so firestore.rules checks
  `uid() in tenantUserIds` with no get(). The trade-offs: a tenant linked
  later doesn't see older notices, and a moved-out tenant could still read
  ones sent while they lived there (the app hides them). A tenant's query
  is a single `array-contains` with age filtered on the device, so no
  composite index. Notices are never edited; the owner deletes them, and
  account deletion sweeps them. One-way only: no replies, so this is not
  user-to-user chat.
- **Documents.** The linked tenant of an *active* tenancy may read its
  `tenancyDocuments` and `tenancyDocumentFiles` (read-only), through the
  existing `linkedTenantOf()` helper. That is one get() per read, only when
  the tenant opens Documents, which is cheaper than stamping
  `tenantUserId` onto every document and backfilling it on each link. A
  tenant's list query must filter on `tenancyId` so the rule can be proven.
  The tenant Home's "Receipts" tile, which opened the same screen as "Rent
  History", became "Documents". The owner's card now says the tenant can
  see them.

## 29. Private notes for tenants

Tenants open the app around rent day and little else. A notebook that is
theirs alone gives them a reason to come back: a gas booking, what the
landlord said, a shopping list.

- **Private, like spending.** `notes/{id}` carries `userId`, and
  firestore.rules allows only that user to read, change or delete it. There
  is no owner or tenant path; the owner never sees a tenant's notes.
- **Text, checklist, or both; pin to top.** One free-text body (≤ 5,000
  characters) and up to 100 checklist rows (≤ 200 characters each), plus
  `pinned`. The rules check the shape and sizes, keep `userId`, `id` and
  `createdAt` fixed, and require `updatedAt` to be the server time.
- **Where they live.** The tenant's Expenses tab is "Expenses | Notes",
  swipeable, like the owner's "Expenses | Issues" (both use `SwipeTabBar`).
  Checklist rows tick right in the list. There is no Notes card on Home:
  Home stays about the rental. Pinning keeps a note at the top of the list.
- **Works offline.** Saving doesn't wait for the server: the screen closes
  at once and Firestore syncs later. Only a rejected write shows an error.
- **No index, no reminders.** The list query is one `userId ==` filter,
  sorted on the device. Reminder dates would need push notifications, which
  the free plan's lack of Cloud Functions rules out for now.
- **Account data.** Account deletion (client sweep and the Function) and
  "Download all my data" (a "My notes" sheet) include notes.


## 30. UPI pay, rent reminders, yearly statement, note reminders, widget

Six small features for an India-first launch, all on the free plan (no
Functions, no Storage, no new Firestore rules).

- **The owner's profile on each tenancy.** A tenant can't read the owner's
  user doc (firestore.rules), so the tenant Home's owner contact line never
  showed outside tests. `ownerName`, `ownerPhone`, `ownerPan` and
  `ownerUpiId` are now copied onto the owner's tenancies, like
  `rentCollection`: when a tenancy is added, when the owner saves one of
  these in More, and from Home whenever a copy is out of date
  (`@data/ownerProfile`). The owner's existing update rule already allows it.
- **Pay by UPI.** The owner adds a UPI ID in More. A tenant with rent pending
  gets "Pay ₹X by UPI", which opens a `upi://pay` link (payee, name, amount,
  "Rent December 2026"), so GPay, PhonePe, Paytm or a bank app can pay it.
  UnitHub never handles the money or learns the result: the owner still
  records the payment, and the button says so. Android 11+ needs the `upi`
  scheme declared in `<queries>` for the link to open.
- **Remind on the Rent tab.** Each tenant with rent overdue or due today gets
  the same WhatsApp/SMS "Remind" as Home's "Due soon" card, following the
  same reminders setting.
- **Yearly rent statement.** Rent history has "Yearly rent statement (for
  HRA)": a one-page PDF for an April–March year, with each month's rent, the
  amount paid and when, the total, what's still pending, and the landlord's
  name and PAN. With several years, the two latest are offered (Android
  alerts allow three buttons).
- **Note reminders, on the phone.** A note can ring at 9 AM tomorrow, this
  weekend, next week or on a picked day. This needs no server: a small
  native module (`ReminderScheduler.kt`) sets an inexact AlarmManager alarm,
  keeps reminders in SharedPreferences, and sets them again after a reboot or
  an update. It's inexact because exact alarms need a permission Play only
  gives alarm and calendar apps; a few minutes late is fine for a note. The
  time lives in MMKV on that phone only (`unithub.noteReminders`), not in
  the note doc, so the notes rules don't change. Android 13+ asks for the
  notification permission the first time a reminder is chosen. This replaces
  #29's "no reminders".
- **Rent review.** Owner Home lists tenants whose rent hasn't changed in 11
  months (rent usually goes up once a year), except ones already in
  "Agreements to renew". Tapping one opens Change rent; "Later" hides it for
  3 months on that phone.
- **Home-screen widget.** `RentWidget` shows this month's rent: for an owner,
  collected of expected across every property and how many tenants are yet
  to pay; for a tenant, what's left to pay and when, or "Paid". The app
  saves the translated text whenever Home loads, and the widget only shows
  it, so it needs no background work. Signing out clears it.
