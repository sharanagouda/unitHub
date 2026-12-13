# UnitHub

UnitHub is a mobile app for managing rented rooms and flats, built for Indian
landlords and their tenants. Owners keep their properties, tenants, rent,
payments, expenses and repairs in one place. Tenants can link to their unit and
see their own rent history and receipts.

Built with bare React Native (iOS + Android) and Firebase.

## Features

### For owners

- **Properties, floors and units.** Model a building as property → floor →
  unit (room). A unit can link to an electricity meter by its RR number.
  Shared meters are detected automatically and their bill can be split across
  units.
- **Tenants and tenancies.** Add a tenant with move-in date, due day, rent and
  deposit. Edit tenancy details, record a move-out, and keep ended tenancies
  for reference.
- **Rent ledger.** Monthly rent periods are generated automatically. Each
  month shows as paid, partial or pending, and any credit carries forward.
  The ledger supports:
  - calendar-month or move-in-anniversary rent cycles
  - full-month or prorated first and last months
  - rent revisions (for example a yearly hike) that never rewrite past months
- **Payments.** Record cash or UPI payments, including partial, multiple,
  lump-sum and overpayments. Void a payment that was entered by mistake,
  with an audit trail.
- **Rent list.** See who has paid and who still owes this month at a glance.
- **Expenses.** Track property expenses.
- **Repairs.** Tenants report issues (with photos), and owners follow them
  through to done.
- **Export and share.** Share rent history as CSV, or a statement or receipt,
  through the phone's share sheet.

### For tenants

- Link to a unit with a short code from the owner. No phone verification is
  needed.
- See your rent ledger, payments and receipts for each unit you rent, and
  switch between units.
- Report repair issues and track their status.
- Keep a personal expense log.

### Account and app

- Anonymous sign-in with an explicit role choice: owner, tenant or both. A
  dual-role account gets a role switcher.
- Account recovery with your phone number and a 6-digit PIN, so a lost or
  reset device doesn't mean a lost account.
- Account deletion (App Store guideline 5.1.1(v)).
- Light and dark themes and an offline banner.
- Multi-country support for India, US, UK, UAE and Singapore, covering
  currency, number grouping (lakh/crore or thousands) and phone formats.
- Firebase App Check in release builds.

> **Free-plan mode:** while the production Firebase project is on the free
> Spark plan, release builds run in an **owner-only "personal rent book"
> mode**. Features that need Cloud Functions or Storage are hidden: tenant
> linking, recovery, move-out, voiding payments, account deletion and repair
> photos. Debug builds always run in full mode against the local emulators.
> To change this, set `PROJECT_ON_FREE_PLAN` in [src/lib/plan.ts](src/lib/plan.ts).

## Tech stack

| Area | Choice |
|---|---|
| App | React Native 0.87 (bare), React 19, TypeScript (strict) |
| Navigation | React Navigation 7 (native stack + bottom tabs) |
| State and storage | Zustand, react-native-mmkv |
| Validation | Zod schemas on every Firestore document |
| Backend | Firebase Auth, Firestore, Cloud Functions, Storage, App Check |
| Testing | Jest (domain, data, lib, UI, app projects), Firestore rules tests on the emulator, Maestro E2E |

Money is always stored as integer paise, and dates as calendar values, never
as floats or instants.

## Getting started

**Prerequisites:** Node 22 (see `.nvmrc`), the
[React Native environment setup](https://reactnative.dev/docs/set-up-your-environment),
JDK 17 for Gradle, JDK 21+ for firebase-tools, CocoaPods (iOS) and the
Firebase CLI.

```sh
npm install
(cd functions && npm install)   # Cloud Functions is its own npm package
npm run pods                    # iOS only
```

### Run locally against the emulators (recommended)

Debug builds connect to the local Firebase emulator suite automatically, so
no real Firebase project is needed:

```sh
npm run functions:build   # compile Cloud Functions once
npm run emulators         # terminal 1: Auth, Firestore, Functions, Storage (UI on :4000)
npm run seed              # load demo owner/tenant data
npm start                 # terminal 2: Metro
npm run android           # or: npm run ios
```

On the role screen, the dev-only **owner-demo**, **tenant-demo** and
**dual-demo** buttons sign you in as the seeded accounts. To try linking as a
tenant, pick Tenant → Redeem Code → `DEMO01`.

Connecting to a real Firebase project, release signing and App Check rollout
are covered in [docs/SETUP.md](docs/SETUP.md).

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Start Metro |
| `npm run android` / `npm run ios` | Build and run the app |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm test` | All Jest projects |
| `npm run test:domain` | Rent engine tests (pure, fast) |
| `npm run test:data` / `test:lib` / `test:ui` | Data layer, lib and theme tests |
| `npm run test:rules` | Firestore and Storage security rules on the emulator |
| `npm run emulators` | Start the full Firebase emulator suite |
| `npm run seed` | Reset the emulators and load demo data |
| `npm run functions:test` / `functions:build` | Cloud Functions tests and build |

E2E flows live in `e2e/` and run with [Maestro](https://maestro.mobile.dev).

## Project structure

```
src/
  domain/      pure TypeScript: rent engine, money, dates, meter split, CSV/statement export
  data/        Firestore refs, Zod schemas, converters, hooks
  features/    screens: auth, owner, tenant, tenancy, units, expenses, repairs, more
  ui/          theme tokens, ThemeProvider, shared components
  navigation/  root/auth/app navigators, owner and tenant tabs
  lib/         auth bootstrap, Firebase singletons, App Check, plan mode, deep links
functions/     Cloud Functions (invites, link codes, recovery, move-out, voiding, account deletion)
tests/rules/   security rules tests
e2e/           Maestro flows
scripts/       emulator seed and icon tooling
docs/          setup guide and design decisions
```

One boundary is enforced by ESLint: **`src/domain` may not import Firebase,
the data layer or React.** This keeps the money logic testable without an
emulator.

## Documentation

- [docs/SETUP.md](docs/SETUP.md): environment, Firebase setup, release signing, App Check, local testing
- [docs/DECISIONS.md](docs/DECISIONS.md): why the rent ledger, payments, auth and data model work the way they do
- [docs/tenant-claim.md](docs/tenant-claim.md): how a tenant links to a tenancy
