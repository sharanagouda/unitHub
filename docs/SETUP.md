# UnitHub — setup

Bare React Native 0.87.1 / React 19.2.3 / TypeScript 6, `@react-native-firebase`.

## What is already done

- Project scaffolded, `com.unithub.app`
- TypeScript strict + `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`
- Path aliases (`@domain`, `@data`, `@features`, `@ui`, `@navigation`, `@lib`)
  wired in tsconfig, babel and jest
- ESLint rule enforcing that `src/domain` imports no Firebase, no data layer, no React
- Pure-TS rent engine + 15 passing tests reproducing PRD §10, §11 and §12
- `firestore.rules`, `storage.rules`, `firestore.indexes.json`
- Rules test suite against the Firestore emulator
- `src/data`: zod schemas + Firestore converters for `User`/`Tenancy`/`RentPeriod`/
  `Payment`, typed collection/doc refs, `useDoc`/`useCollection`
- `functions/`: a separate npm package (own `package.json`, own `tsconfig.json` —
  see its `exclude` in the root `tsconfig.json`) implementing
  `createTenantInvite` and `claimTenantInvite` — see docs/tenant-claim.md and
  the "tenant invite" decisions in docs/DECISIONS.md
- Navigation + auth shell: anonymous sign-in + an explicit role choice
  (RoleSelectScreen), a role-based router (owner / tenant / dual-role
  switcher) in `src/navigation`, and the bootstrap logic in
  `src/lib/useAuthBootstrap.ts`. Phone OTP sign-in (`PhoneSignInScreen`/
  `AuthNavigator`) and the deep-link invite claim are dormant, not deleted —
  see docs/DECISIONS.md. `App.tsx` now renders this instead of the RN
  boilerplate screen. Deep-link *parsing* is unit-tested
  (`src/lib/inviteLink.ts`); the native URL-scheme registration that lets the
  OS hand a `unithub://` link to the app is not — see DECISIONS.md #9.
- Jest mocks `@react-native-firebase/{auth,firestore,functions}` and
  `react-native-mmkv` (`__mocks__/`) so the `app` project can render the real
  `App.tsx` without hitting native modules, the firebase-js-sdk web fallback,
  or `react-native-nitro-modules` — see each mock file's own comment for why
  each one needed it (the mmkv one in particular: its own `isTest()` Jest
  auto-mock doesn't work, see that file)
- A themed design system in `src/ui`: light/dark color tokens (never a raw
  hex in a screen — grep for one, there's none left), spacing/typography
  scales, a `ThemeProvider` (explicit override, persisted via
  `react-native-mmkv`, falling back to the system scheme), and the primitives
  screens actually use (`Screen`, `ThemedText`, `ThemedButton`, `Card`,
  `ListRow`, `EmptyState`, `Badge`, `ThemeToggle`)
- Real owner/tenant screens: a tenancy list (`OwnerHomeScreen`,
  `TenantHomeScreen` — the latter shows the ledger inline when there's
  exactly one tenancy, else the switcher tenant-claim.md describes) and a
  `LedgerScreen` that subscribes to a tenancy's rent periods + payments,
  runs the existing `computeLedger` on them, and offers "export history" /
  "share statement" through the OS share sheet — see DECISIONS.md #11 for
  why share-based and not a real file, and #10 for the access-expiry rule
  this screen's read access now depends on
- `src/domain/export/{csv,statement}.ts`: pure formatters backing the export
  above — CSV escaping, plain-decimal amounts for spreadsheet import, and a
  deliberately unnumbered per-period statement (DECISIONS.md #13)
- Component tests for the three new screens
  (`src/features/{owner,tenant,tenancy}/**/__tests__`) against a small fake
  Firestore (`src/features/testUtils/fakeFirestore.ts`) — covering loading/
  empty/error states, paid/partial/pending/credit ledgers, mixed cash+UPI
  payments, and the tenant unit-switcher. Built on bare `react-test-renderer`
  (already a dependency), not `@testing-library/react-native` (not
  installed) — a predicate-based `root.find(...)` turned out to be the
  reliable way to locate a `Pressable` here; `findAllByType(Pressable)`
  came up empty under this RN/test-renderer combination
- `Property`/`Floor`/`Unit`/`Meter` data model (`src/data/schemas/`,
  `@data/refs`, `firestore.rules`) — a `Unit` (room) optionally links to one
  `Meter`, identified by its electricity-board RR number; shared vs.
  separate is derived by counting `unitsByMeter(meterId)`, never cached (see
  DECISIONS.md #12). `@domain/meter.ts`'s `splitMeterBillAcrossUnits` is the
  pure math for dividing a shared meter's bill. Data layer + rules only — no
  owner-facing screen creates one of these yet, and nothing wires a split
  bill into `RentPeriod.lineItems[]` (DECISIONS.md #13's "Non-rent charges")
- Phone entry and OTP verification live on one screen
  (`PhoneSignInScreen.tsx`): the number locks once a code is sent, with a
  "Change number" link to edit it, so the code and the number it's for are
  visible together instead of a two-screen hop
- `AddTenantScreen.tsx`: the owner's first real create flow — name, phone,
  move-in date, due day, rent, deposit, straight into a new `tenancies/{id}`
  doc (`unitId` is a synthetic placeholder; a tenancy doesn't require a real
  Property/Unit anywhere in rules or schema yet). Deliberately excludes
  sending an invite and any Property/Floor/Unit creation UI
- `ProfileScreen.tsx` for both roles: phone and roles read-only (from
  Firebase Auth / the user doc), display name editable via `updateDoc`
  (`UserDoc.name`, newly optional). Reached from a header-right button on
  both home screens — kept out of each screen's own body on purpose, so
  neither screen's in-body layout (and the footer e2e taps by position) moves
- Account recovery (phone + 6-digit PIN) for anonymous accounts —
  mandatory for a new owner (`SetRecoveryScreen`, `useAuthBootstrap`'s
  `needsRecovery` phase), optional for a tenant, both reachable afterward
  as "Account recovery" in More (`ChangeRecovery` route). Losing the device
  recovers the original uid via `RecoverAccountScreen` →
  `recoverAccount` → `signInWithCustomToken`, no SMS. See DECISIONS.md #15
  — including the `redeemLinkCode` re-link/backfill fix (rent history,
  receipts, and `personalExpenses`) bundled into the same pass
- A global `NetworkStatusBanner` (`@react-native-community/netinfo`) for
  real device connectivity, an Android hardware-back-button confirm
  (`BackExitHandler.tsx`), the app version in `MoreScreen`'s footer, and
  non-white native launch screens on both platforms — see DECISIONS.md #15

## Scripts

| command | what it does |
|---|---|
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test:domain` | rent engine tests (pure node, ~0.5s) |
| `npm run test:data` | data-layer schema/converter tests (pure node) |
| `npm run test:lib` | `src/lib`'s pure-logic tests, e.g. invite-link parsing (pure node) |
| `npm run test:ui` | `resolveTheme`/token tests (pure node) |
| `npx jest --selectProjects app` | renders `App.tsx` + the owner/tenant/ledger screens against the `__mocks__/` |
| `npm run test:watch` | the domain tests, in watch mode |
| `npm run test:rules` | security rules against the Firestore emulator |
| `npm run emulators` | full emulator suite + UI on :4000 |
| `npm run lint` | eslint |
| `npm run pods` | `bundle exec pod install` |
| `npm run functions:test` | `functions/`'s own pure-logic tests |
| `npm run functions:typecheck` | `functions/`'s own `tsc --noEmit` |
| `npm run functions:build` | compiles `functions/src` → `functions/lib` |

`functions/` isn't part of the root npm project — run `npm install` inside it
once before its scripts (or the emulator's `functions` codebase) will work.

### JDK note

Gradle needs JDK 17 (your global `JAVA_HOME`); firebase-tools 15.x needs JDK 21+.
The emulator scripts prepend a 21+ JDK to `PATH` themselves, so both work without
you switching anything.

---

## What only you can do

### 1. Create the Firebase projects

Two of them — never develop against production data.

- `unithub-dev`
- `unithub-prod`

Both need Firestore (Native mode), Authentication, Storage, and the **Blaze
plan** (Cloud Functions requires it).

### 2. Register the apps and drop in the config files

For each project, register an iOS app (`com.unithub.app`) and an Android app
(`com.unithub.app`), then:

**iOS** — add `GoogleService-Info.plist` **through Xcode**:
File → Add Files to "UnitHub" → check *Copy items if needed* → check the app
target. Dragging it into the folder in Finder is not enough; it must appear in
Build Phases → Copy Bundle Resources or Firebase will fail at runtime with no
useful error.

**Android** — `google-services.json` into `android/app/`.

> **Status**: Android's `google-services.json` is now the real one, for the
> `unithub-a4b55` project — present locally (gitignored, not in this repo),
> the `google-services` Gradle plugin is applied (`android/build.gradle` +
> `android/app/build.gradle`, §3 below), and `./gradlew assembleDebug`
> confirms it's actually processed: `processDebugGoogleServices` generates
> `unithub-a4b55`-stamped resources, not just a successful build with the
> file sitting unused. iOS's `GoogleService-Info.plist` is still the
> `demo-unithub` placeholder; it needs its own real plist from the same
> project, added through Xcode as above, plus the matching phone-auth URL
> scheme in `Info.plist` (see §4 below), before an iOS build can point at the
> real project.
>
> Debug builds use `android/app/src/debug/google-services.json` instead, a
> committed placeholder for `demo-unithub` (fake key). The project ID *does*
> matter: `connectEmulatorsInDev()` sends calls to localhost, but a callable's
> emulator URL includes the project ID, and `npm run emulators` serves only
> `demo-unithub` — a debug build stamped `unithub-a4b55` gets NOT_FOUND from
> every Cloud Function. Release builds keep the real file.

### 3. Native wiring

Done already on both platforms — `AppDelegate.swift` calls
`FirebaseApp.configure()`, and both `android/*.gradle` files below apply the
`google-services` plugin. Left here as reference, not a pending step.

**`ios/UnitHub/AppDelegate.swift`** — configure Firebase before RN boots:

```swift
import FirebaseCore
// first line of didFinishLaunchingWithOptions:
FirebaseApp.configure()
```

**`ios/Podfile`** — if `pod install` fails with Swift/static-framework errors
(common once Crashlytics or Analytics are added), add at the top:

```ruby
$RNFirebaseAsStaticFramework = true
use_frameworks! :linkage => :static
```

**`android/build.gradle`** (project level):
```gradle
classpath 'com.google.gms:google-services:4.4.2'
```

**`android/app/build.gradle`**:
```gradle
apply plugin: 'com.google.gms.google-services'
android { defaultConfig { multiDexEnabled true } }   // Firestore pushes past 64k methods
```

Then `npm run pods`.

### 4. Anonymous sign-in + linking codes (do this now — this is the active auth path)

Phone verification is dormant (see docs/DECISIONS.md) — every sign-in is
anonymous, and a tenant links to a unit with a short code instead of a
verified phone number. For a real build to work against the real project
(not just the emulator, where none of this is required):

- **Enable Anonymous** as a sign-in method: Firebase console →
  Authentication → Sign-in method → Anonymous → Enable. Without this,
  `signInAnonymously()` fails with `auth/operation-not-allowed` and the app
  never gets past the splash screen in a release build.
- **Deploy the new Cloud Functions** — `createLinkCode`, `redeemLinkCode`,
  `becomeOwner`, `setRecoveryCredential`, `recoverAccount` (and the
  already-existing ones). See step 7 below; nothing calls them until
  they're live on whichever project a build points at.
- `devSignInAsSeed` is safe to deploy alongside the rest even though it's a
  dev-only "sign in as a seeded account" tool — it refuses to run outside
  the Functions emulator (checks `FUNCTIONS_EMULATOR`, which a caller can't
  forge), so it's a no-op in production regardless of what ships client-side.

### 5. Phone auth (dormant — only needed if/when this is reactivated)

Not required for the current anonymous + linking-code flow. Left here for
whenever real SMS verification comes back (e.g. an opt-in "secure my
account" step once the project is on Blaze):

- **iOS**: upload an APNs auth key to Firebase. Phone auth uses a silent push to
  verify the device; without it every sign-in falls back to a reCAPTCHA webview.
- **Android**: register **three** SHA-256 fingerprints — debug keystore, your
  release keystore, and **Play App Signing**. Missing the last one is why
  "works in my build, fails from the Play Store" happens.
- Enable Play Integrity API.
- Add **test phone numbers with fixed OTPs** in the Firebase console. Apple's
  reviewers cannot receive an Indian SMS; this is a common rejection cause.

### 6. Deploy rules before writing any data

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage --project unithub-dev
```

### 7. Cloud Functions dependencies

```bash
cd functions && npm install
```

Needed before `npm run emulators` will actually serve any of the callables,
and before `firebase deploy --only functions` will work.

### 8. Android release signing

Release builds read `android/keystore.properties` (gitignored, as are
`*.jks`/`*.keystore`). Create the upload key once and **back it up
somewhere safe** — losing it means you can't ship updates without a Play
support reset:

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore ~/keys/unithub-upload.jks \
  -alias unithub-upload -keyalg RSA -keysize 2048 -validity 10000
```

Then create `android/keystore.properties`:

```properties
storeFile=/Users/<you>/keys/unithub-upload.jks
storePassword=...
keyAlias=unithub-upload
keyPassword=...
```

Without it, a release build falls back to the debug key (with a Gradle
warning) — fine for a local `--mode release` run, but Play rejects it.
Build the store bundle with `cd android && ./gradlew bundleRelease`, and
enroll in **Play App Signing** on first upload.

### 9. App Check

Release builds attest themselves with App Attest (iOS, DeviceCheck
fallback) and Play Integrity (Android) — `src/lib/appCheck.ts`. `__DEV__`
builds skip it entirely; the emulator suite never checks it. Console setup,
in the Firebase project the release build points at:

1. **App Check → Apps → register both apps.** iOS: App Attest (and
   DeviceCheck — upload a DeviceCheck key from the Apple Developer portal).
   Android: Play Integrity — link the Google Cloud project in Play Console
   and add the **release keystore's and Play App Signing's SHA-256**
   fingerprints to the Android app in Firebase project settings.
2. **iOS capability:** Xcode → UnitHub target → Signing & Capabilities →
   **+ App Attest** (adds the `appattest-environment` entitlement; the
   App ID in the Apple Developer portal needs App Attest enabled too).
3. **Roll out in two steps — don't enforce on day one.**
   - Ship with `ENFORCE_APP_CHECK=false` (`functions/.env`) and Firestore/
     Storage enforcement **off**. Watch App Check → *Metrics* until nearly
     all requests are "verified" (older app versions without App Check
     show as "unverified").
   - Then set `ENFORCE_APP_CHECK=true`, `firebase deploy --only functions`,
     and turn on **Enforce** for Cloud Firestore and Storage in the console.
     From then on, a sideloaded/debug build against the real project is
     rejected unless you register its debug token under App Check → Apps →
     *Manage debug tokens*.

---

## Layout

```
src/
  domain/      pure TS. money, dates, ids, types, rent/, export/ (CSV + statement
               formatters), meter.ts (shared-meter bill splitting). No Firebase,
               no React.
  data/        firestore refs, zod schemas (tenancy/rentPeriod/payment/user plus
               property/floor/unit/meter), converters, useDoc/useCollection
  features/    auth/ owner/ tenant/ tenancy/ (TenancyListView, LedgerScreen) —
               public/ and any create/edit form (add tenant, record a payment)
               not started; testUtils/ (fakeFirestore, fixtures) is test-only
  ui/          theme tokens (colors/spacing/typography), ThemeProvider, and the
               primitive components screens are built from
  navigation/  RootNavigator/AuthNavigator/AppNavigator, typed param lists
  lib/         auth + functions singletons, the auth bootstrap decision tree,
               deep-link parsing — analytics/errors/formatting are still to add
tests/rules/   security rules tests
functions/     Cloud Functions — its own npm package, deployed separately
__mocks__/     manual Jest mocks for native modules jest can't run for real
docs/
```

The one hard boundary: **`domain/` may not import `data/`**, enforced by ESLint.
It is what keeps the money logic testable without an emulator, and stops a
Firestore schema change from quietly altering a rent calculation.

---

## Local testing with dummy data

Everything below runs against the emulator suite only (`demo-unithub`).

```bash
npm run functions:build   # compile functions/src → functions/lib once
npm run emulators         # terminal 1
npm run seed               # wipes the Auth + Firestore emulators, then loads demo data
npm start                  # Metro
```

The Functions emulator serves `functions/lib/index.js` (the compiled output,
`package.json`'s `main`), not `functions/src` directly — the root
`npm run emulators` script does not build first. Skipping the build step
means any callable added or changed since the last build simply doesn't
exist on the emulator yet, which surfaces client-side as a generic
`NOT_FOUND` from that callable rather than anything build-related.
`cd functions && npm run build:watch` keeps it compiling on save while you
work; the already-running emulator picks up a changed `lib/` file and
reloads that function on its own. `npm run functions:build` (from the repo
root) does the same one-off build as above, for when you just need it
current, not watched.

`npm run seed` (`scripts/seed-emulator.mjs`) creates these fixed-uid accounts
and a rich Firestore fixture for each. Sign-in itself is anonymous now (no
phone/OTP), so there's no number to type — a fresh launch is always a new,
empty account. Two ways to actually reach this seed data from the app:

| account | role | what's there | how to sign in as it |
|---|---|---|---|
| owner-demo | owner | 5 tenancies: paid / partial / pending months, a ₹5,000 credit, an ended tenancy, an unclaimed tenant | RoleSelectScreen's dev-only "owner-demo" button (`__DEV__` + emulator only) |
| tenant-demo | tenant | 2 tenancies (one ended), so the unit switcher shows | RoleSelectScreen's dev-only "tenant-demo" button |
| dual-demo | owner + tenant | role switcher | RoleSelectScreen's dev-only "dual-demo" button |
| (none seeded) | tenant | claims the unclaimed "Neha Gupta" tenancy | pick Tenant → Redeem Code → type `DEMO01` (the one seeded linkCode, valid 48h from the last `npm run seed`) |

The dev-only buttons call `devSignInAsSeed` (mints a custom token for that
exact uid) — they only render when `__DEV__` is true, and the function
itself refuses to run outside the Functions emulator regardless, so neither
side of this can reach a real build.

### E2E (Maestro)

`e2e/` has been rewritten for the anonymous + linking-code flow:
`01-auth-validation.yaml` through `05-invite-claim.yaml`, plus
`devSignIn.yaml` and `signOut.yaml`. The old phone-OTP flows (`login.yaml`,
`fetchOtp.js`, `06-phone-otp-same-screen.yaml`) are gone.

Run them against a Metro that isn't hot-reloading: Fast Refresh resets
in-memory state such as the role switch, and raises a dev-only warning
toast over the Sign out button.

### iOS pod install on a slow connection

`pod install` downloads three large prebuilt archives (React Native core,
its dependencies, Hermes) from Maven Central, and resets on a flaky
connection abort the whole install. Download them with `curl -C -` (resume)
and point CocoaPods at the local files:

```bash
RCT_USE_LOCAL_RN_DEP=/path/rndeps-debug.tar.gz \
RCT_TESTONLY_RNCORE_TARBALL_PATH=/path/rncore-debug.tar.gz \
HERMES_ENGINE_TARBALL_PATH=/path/hermes-debug.tar.gz \
pod install
```

