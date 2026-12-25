# Play Console answers — UnitHub (free-plan build)

## Data safety

**Does your app collect or share any of the required user data types?** Yes

**Is all of the user data collected by your app encrypted in transit?** Yes

**Do you provide a way for users to request that their data is deleted?** Yes
(in the app, and via the account-deletion web page)

### Data types — all "Collected", none "Shared"

| Category → type | Collected | Shared | Optional? | Purpose |
|---|---|---|---|---|
| Personal info → Name | Yes | No | Optional | App functionality |
| Personal info → Email address | Yes | No | Required | App functionality, Account management |
| Personal info → Phone number | Yes | No | Optional | App functionality |
| Personal info → Address | Yes | No | Required (property address) | App functionality |
| Personal info → Other info (PAN) | Yes | No | Optional | App functionality |
| Financial info → User payment info (an owner's UPI ID, so tenants can pay them) | Yes | No | Optional | App functionality |
| Financial info → Other financial info (rent, payments, charges, expenses, electricity readings; a tenant's own spending and budget) | Yes | No | Required | App functionality |
| Photos and videos → Photos (tenant document photos the owner takes or picks) | Yes | No | Optional | App functionality |
| Messages → Other in-app messages (notices an owner sends to their tenants) | Yes | No | Optional | App functionality |
| App activity → Other user-generated content (a tenant's private notes and checklists) | Yes | No | Optional | App functionality |
| App info and performance → Crash logs | Yes | No | Required | Analytics (app stability) |
| App info and performance → Diagnostics | Yes | No | Required | Analytics (app stability) |
| Device or other IDs | No* | — | — | — |

Photos are only the ones the owner chooses to add as tenant documents; the app
never scans the gallery. The linked tenant of that tenancy can view them. They
are deleted when the tenant moves out.

Notices are one-way, owner → their own linked tenants: short text, no replies,
no photos. Not a chat between strangers.

For every type: "Processed ephemerally?" No. "Is this data required?" as in the table.

\* App Check / Play Integrity tokens prove the app is genuine but aren't stored
against the user. If the console asks about them, declare "Device or other IDs
→ Collected, App functionality / Fraud prevention, security".

Crash logs and diagnostics come from Firebase Crashlytics: stack traces, device
model, OS version and a random account id. No name, email, phone or PAN.

Not "shared": a linked tenant seeing their own rent records, documents and
notices, or their owner's name, phone, PAN and UPI ID, and anything the user sends from the share sheet or WhatsApp/SMS, are
user-initiated transfers between the app's own users, which Play doesn't count
as sharing.

"Pay by UPI" opens the tenant's own UPI app with the owner's UPI ID and the
amount filled in. UnitHub doesn't process the payment or learn its result, so
no payment data goes anywhere. Note reminders are scheduled on the phone
(Android alarms); nothing is sent to a server.

Find a home: a listing's contact name, phone and (only if the owner opts in)
address are seen by other UnitHub users. This is the owner publishing their own
listing inside the app, a user-initiated transfer between users, so it is still
not "shared" in Play's sense. Listings are user-generated content: users can
report one from the listing (hidden for everyone at 4 reports, and at once for
whoever reported it), which covers Play's UGC reporting requirement.

Not collected: location, contacts, videos, audio, files, calendar, health,
SMS or email, web history or app activity.

## Other declarations
- **Content rating questionnaire:** Utility/productivity; no violence, sexual
  content, gambling, user-to-user chat, or location sharing. Answer "Yes" to
  user-generated content (Find a home listings, reportable in the app). Expect
  "Everyone" or "3+"
- **Target audience:** 18 and over
- **Ads:** No ads
- **Government app:** No · **Financial features:** No loans, banking or
  payments processed in the app (it only records payments made elsewhere)
- **Health:** No
- **Account deletion URL:** the hosted account-deletion page
- **App access:** "All or some functionality is restricted" → give Google a
  test account (email + password) with sample data
