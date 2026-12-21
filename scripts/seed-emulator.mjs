#!/usr/bin/env node
/**
 * Seeds the local emulator suite (`npm run emulators`) with demo accounts and
 * ledgers for manual / E2E testing. Never runs against a real project: it
 * refuses to start unless both emulator host vars are set, and it only ever
 * targets `demo-unithub`.
 *
 *   npm run seed
 *
 * Sign-in is anonymous now (no phone/OTP — see docs/DECISIONS.md), so there
 * is no number to type in and no fixed uid a fresh app launch can become.
 * This script still creates the same fixed-uid Auth users and rich
 * Firestore fixtures below (owner-demo / tenant-demo / dual-demo) — they're
 * still useful for inspecting data directly in the Emulator UI
 * (http://localhost:4000/firestore) or in rules/unit tests — but reaching
 * them through the app itself takes one of two paths:
 *
 *   1. Tenant-side, end to end, with zero extra steps: launch the app
 *      (signs in anonymously on its own) → "I'm a Tenant" → Redeem Code →
 *      type DEMO01 → lands on the seeded "Neha Gupta" tenancy (unit 201,
 *      ₹20,000/month). This is the one seeded linkCode below.
 *   2. Owner-side: there is no way to "become" owner-demo/dual-demo from a
 *      fresh anonymous sign-in, since nothing proves which anonymous
 *      account is "really" them. Pick "I'm an Owner" and build a scenario
 *      by hand instead (Add Property → Add Unit → Add Tenant → More →
 *      Tenant invite codes → Generate → switch to a second fresh install
 *      as Tenant → Redeem Code) — the owner-demo/dual-demo fixture data
 *      below exercises the same screens for anyone inspecting Firestore
 *      directly, it just isn't reachable by signing in as them anymore.
 *
 *   +91 90000 00001  owner-demo    — 4 tenancies: paid/partial/pending, credit, ended, unclaimed
 *   +91 90000 00002  tenant-demo   — 2 tenancies (one ended) → unit switcher
 *   +91 90000 00003  dual-demo     — owner+tenant, role switcher
 *
 * The owner-demo account also gets 5 demo expenses across 4 categories and
 * 3 months, for the Expenses tab's filters, plus a real Property -> Floor
 * -> Unit hierarchy (1 property, 3 floors, 7 units, two left vacant) that
 * every demo tenancy's unitId resolves into, for the Units tab. The
 * dual-demo account gets a small hierarchy of its own too, for Karan's
 * tenancy. Two demo repairs round this out: one open (reported by
 * tenant-demo), one completed by the owner with a cost already linked to
 * an expense — for the Home tab's "Open issues" section and both roles'
 * Issues tab.
 */
import { createRequire } from 'node:module';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';

const PROJECT_ID = 'demo-unithub';
initializeApp({ projectId: PROJECT_ID });
const auth = getAuth();
const db = getFirestore();

const rupees = r => r * 100;
const ts = iso => Timestamp.fromDate(new Date(iso));
const now = Timestamp.now();

const USERS = [
  { uid: 'owner-demo', phone: '+919000000001', roles: ['owner'] },
  { uid: 'tenant-demo', phone: '+919000000002', roles: ['tenant'] },
  { uid: 'dual-demo', phone: '+919000000003', roles: ['owner', 'tenant'] },
];

function tenancy(id, over) {
  return {
    id,
    ownerId: 'owner-demo',
    tenantUserId: null,
    moveOutDate: null,
    status: 'active',
    dueDay: 5,
    cycle: 'calendar-month',
    proration: 'full-month',
    createdAt: ts('2026-05-01'),
    inviteToken: null,
    inviteSentAt: null,
    claimedAt: null,
    accessExpiresAt: null,
    ...over,
  };
}

const lastDay = key => {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Periods for a calendar-month tenancy, with the paid/status cache filled in
 *  from the payments' allocations — the same derivation computeLedger does. */
function periodsFor(t, keys, payments) {
  const rentPaise = t.rentRevisions.at(-1).rentPaise;
  return keys.map(key => {
    const id = `${t.id}_${key}`;
    const paidPaise = payments
      .flatMap(p => p.allocations)
      .filter(a => a.rentPeriodId === id)
      .reduce((s, a) => s + a.amountPaise, 0);
    return {
      id,
      tenancyId: t.id,
      ownerId: t.ownerId,
      tenantUserId: t.tenantUserId,
      accessExpiresAt: t.accessExpiresAt,
      key,
      from: `${key}-01`,
      to: `${key}-${lastDay(key)}`,
      dueDate: `${key}-${String(Math.min(t.dueDay, lastDay(key))).padStart(2, '0')}`,
      rentPaise,
      lineItems: [],
      expectedPaise: rentPaise,
      paidPaise,
      status: paidPaise >= rentPaise ? 'paid' : paidPaise > 0 ? 'partial' : 'pending',
    };
  });
}

let paymentSeq = 0;
function payment(t, amountRupees, paidOn, method, allocations, extra = {}) {
  paymentSeq += 1;
  return {
    id: `${t.id}_pay${paymentSeq}`,
    tenancyId: t.id,
    ownerId: t.ownerId,
    tenantUserId: t.tenantUserId,
    accessExpiresAt: t.accessExpiresAt,
    amountPaise: rupees(amountRupees),
    paidOn,
    method,
    allocations: allocations.map(([key, r]) => ({ rentPeriodId: `${t.id}_${key}`, amountPaise: rupees(r) })),
    ...extra,
  };
}

// --- tenancies ---------------------------------------------------------------

const ravi = tenancy('t-ravi', {
  unitId: 'unit-101',
  tenantUserId: 'tenant-demo',
  tenantName: 'Ravi Kumar',
  tenantPhone: '+919000000002',
  moveInDate: '2026-06-12',
  rentRevisions: [{ effectiveFrom: '2026-06-12', rentPaise: rupees(18000) }],
  depositPaise: rupees(54000),
  claimedAt: ts('2026-06-13'),
});
const raviPayments = [
  payment(ravi, 18000, '2026-06-12', 'upi', [['2026-06', 18000]], { receiptNo: 'UPI-4411' }),
  payment(ravi, 10000, '2026-07-04', 'cash', [['2026-07', 10000]]),
  payment(ravi, 8000, '2026-07-15', 'upi', [['2026-07', 8000]]),
  payment(ravi, 18000, '2026-08-05', 'bank', [['2026-08', 18000]], { note: 'NEFT from HDFC' }),
  payment(ravi, 12000, '2026-09-08', 'cash', [['2026-09', 12000]], { note: 'Rest after Diwali bonus' }),
];
const raviPeriods = periodsFor(ravi, ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10'], raviPayments);

const priya = tenancy('t-priya', {
  unitId: 'unit-102',
  tenantName: 'Priya Sharma',
  tenantPhone: '+919000000005',
  moveInDate: '2026-08-01',
  rentRevisions: [{ effectiveFrom: '2026-08-01', rentPaise: rupees(15000) }],
  depositPaise: rupees(30000),
});
// One lump sum covering three months, ₹5,000 left over as credit.
const priyaPayments = [
  payment(priya, 50000, '2026-08-02', 'bank', [['2026-08', 15000], ['2026-09', 15000], ['2026-10', 15000]]),
];
const priyaPeriods = periodsFor(priya, ['2026-08', '2026-09', '2026-10'], priyaPayments);

// Same person as `ravi` below (same tenantUserId/tenantPhone) — an ended
// tenancy before their current one, not a different tenant. Same tenantName
// as `ravi` deliberately: two tenancies under one phone number are the same
// human renting at two different times/units, and a mismatched name here
// made the demo look like tenant-demo was seeing a stranger's rent.
const arjun = tenancy('t-arjun', {
  unitId: 'unit-103',
  tenantUserId: 'tenant-demo',
  tenantName: 'Ravi Kumar',
  tenantPhone: '+919000000002',
  moveInDate: '2026-01-01',
  moveOutDate: '2026-03-31',
  status: 'ended',
  rentRevisions: [{ effectiveFrom: '2026-01-01', rentPaise: rupees(14000) }],
  depositPaise: rupees(28000),
  createdAt: ts('2025-12-20'),
  claimedAt: ts('2026-01-02'),
  accessExpiresAt: ts('2027-03-31'),
});
const arjunPayments = [
  payment(arjun, 14000, '2026-01-05', 'upi', [['2026-01', 14000]]),
  payment(arjun, 14000, '2026-02-05', 'upi', [['2026-02', 14000]]),
  payment(arjun, 14000, '2026-03-04', 'cash', [['2026-03', 14000]]),
];
const arjunPeriods = periodsFor(arjun, ['2026-01', '2026-02', '2026-03'], arjunPayments);

const neha = tenancy('t-neha', {
  unitId: 'unit-201',
  tenantName: 'Neha Gupta',
  tenantPhone: '+919000000004',
  moveInDate: '2026-10-15',
  rentRevisions: [{ effectiveFrom: '2026-10-15', rentPaise: rupees(20000) }],
  depositPaise: rupees(40000),
  createdAt: now,
  // Dormant phone-invite fixture, left in place for when that flow is
  // reactivated — the active path for this seed is the linkCode below.
  inviteToken: 'demo-invite-token-neha',
  inviteSentAt: now,
  linkCode: 'DEMO01',
  linkCodeExpiresAt: Timestamp.fromMillis(Date.now() + 48 * 60 * 60 * 1000),
});

const sana = tenancy('t-sana', {
  unitId: 'unit-202',
  tenantUserId: 'dual-demo',
  tenantName: 'Sana Iyer',
  tenantPhone: '+919000000003',
  moveInDate: '2026-09-01',
  rentRevisions: [{ effectiveFrom: '2026-09-01', rentPaise: rupees(12000) }],
  depositPaise: rupees(24000),
  claimedAt: ts('2026-09-02'),
});
const sanaPayments = [payment(sana, 12000, '2026-09-03', 'upi', [['2026-09', 12000]])];
const sanaPeriods = periodsFor(sana, ['2026-09', '2026-10'], sanaPayments);

const karan = tenancy('t-karan', {
  unitId: 'unit-d1',
  ownerId: 'dual-demo',
  tenantName: 'Karan Singh',
  tenantPhone: '+919000000006',
  moveInDate: '2026-10-01',
  rentRevisions: [{ effectiveFrom: '2026-10-01', rentPaise: rupees(9500) }],
  depositPaise: rupees(19000),
});
const karanPeriods = periodsFor(karan, ['2026-10'], []);

// --- expenses --------------------------------------------------------------

let expenseSeq = 0;
function expense(ownerId, category, amountRupees, date, note) {
  expenseSeq += 1;
  return { id: `exp${expenseSeq}`, ownerId, category, amountPaise: rupees(amountRupees), date, note, createdAt: ts(date) };
}

const EXPENSES = [
  expense('owner-demo', 'repairs', 450, '2026-08-12', 'Bathroom tap leak'),
  expense('owner-demo', 'utilities', 2000, '2026-09-05', 'Electricity bill — common area'),
  expense('owner-demo', 'maintenance', 1200, '2026-09-20', 'Lift servicing'),
  expense('owner-demo', 'supplies', 800, '2026-10-02', 'Cleaning supplies'),
  expense('owner-demo', 'repairs', 3500, '2026-10-15', 'Plumbing repair — unit for Sana'),
];

// --- repairs -----------------------------------------------------------------

// repair-2 links to exp5 above — "Plumbing repair — unit for Sana" already
// anticipated exactly this, so the owner's completed-with-cost flow has a
// real, consistent demo trail to show.
const REPAIRS = [
  {
    id: 'repair-1', ownerId: 'owner-demo', tenancyId: 't-ravi', unitId: 'unit-101',
    tenantUserId: 'tenant-demo', accessExpiresAt: null, reportedByUid: 'tenant-demo',
    title: 'Leaking bathroom tap', photoUrls: [], status: 'open',
    reportedAt: ts('2026-10-18'), completedAt: null, completedBy: null, expenseId: null,
  },
  {
    id: 'repair-2', ownerId: 'owner-demo', tenancyId: 't-sana', unitId: 'unit-202',
    tenantUserId: 'dual-demo', accessExpiresAt: null, reportedByUid: 'dual-demo',
    title: 'Plumbing repair — unit for Sana', photoUrls: [], status: 'completed',
    reportedAt: ts('2026-10-10'), completedAt: ts('2026-10-15'), completedBy: 'owner', expenseId: 'exp5',
  },
];

// --- properties / floors / units ---------------------------------------------

function property(id, ownerId, name, addressLine, city) {
  return { id, ownerId, name, addressLine, city, status: 'active' };
}
function floor(id, ownerId, propertyId, label) {
  return { id, ownerId, propertyId, label, status: 'active' };
}
function unit(id, ownerId, propertyId, floorId, label) {
  return { id, ownerId, propertyId, floorId, label, meterId: null, status: 'active' };
}

const PROPERTIES = [
  property('prop-main', 'owner-demo', 'Shanti Residency', '12 MG Road', 'Bengaluru'),
  property('prop-dual', 'dual-demo', 'Dual Demo House', '5 Residency Road', 'Bengaluru'),
];

const FLOORS = [
  floor('floor-g', 'owner-demo', 'prop-main', 'Ground Floor'),
  floor('floor-1', 'owner-demo', 'prop-main', '1st Floor'),
  floor('floor-2', 'owner-demo', 'prop-main', '2nd Floor'),
  floor('floor-dual-1', 'dual-demo', 'prop-dual', 'Ground Floor'),
];

// unit-g1/unit-g2 are left unassigned by any tenancy — vacant. unit-103
// is assigned to Arjun's ENDED tenancy — also vacant, exercising the
// "ended tenancy -> vacant" rule directly in seed data.
const UNITS = [
  unit('unit-g1', 'owner-demo', 'prop-main', 'floor-g', 'G1'),
  unit('unit-g2', 'owner-demo', 'prop-main', 'floor-g', 'G2'),
  unit('unit-101', 'owner-demo', 'prop-main', 'floor-1', '101'),
  unit('unit-102', 'owner-demo', 'prop-main', 'floor-1', '102'),
  unit('unit-103', 'owner-demo', 'prop-main', 'floor-1', '103'),
  unit('unit-201', 'owner-demo', 'prop-main', 'floor-2', '201'),
  unit('unit-202', 'owner-demo', 'prop-main', 'floor-2', '202'),
  unit('unit-d1', 'dual-demo', 'prop-dual', 'floor-dual-1', 'D1'),
  unit('unit-d2', 'dual-demo', 'prop-dual', 'floor-dual-1', 'D2'),
];

// --- write ---------------------------------------------------------------------

async function main() {
  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error('Refusing to seed: emulator host env vars are not set.');
  }

  // Full reset, not just an overwrite of the seeded docs: accounts and
  // user docs created by earlier test sign-ins (e.g. the invitee, who has no
  // seeded uid) would otherwise leak roles into the next run.
  const base = `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}`;
  await fetch(`${base}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/accounts`, {
    method: 'DELETE',
  });

  for (const u of USERS) {
    await auth.createUser({ uid: u.uid, phoneNumber: u.phone });
  }

  const docs = [
    // Owners have a recovery phone, like any real owner past sign-up —
    // without it the app stops at the mandatory "Secure your account" step.
    ...USERS.map(u => [
      'users',
      { id: u.uid, roles: u.roles, phone: u.phone, ...(u.roles.includes('owner') ? { recoveryPhone: u.phone } : {}) },
    ]),
    ...PROPERTIES.map(p => ['properties', p]),
    ...FLOORS.map(f => ['floors', f]),
    ...UNITS.map(u => ['units', u]),
    ...[ravi, priya, arjun, neha, sana, karan].map(t => ['tenancies', t]),
    ...[...raviPeriods, ...priyaPeriods, ...arjunPeriods, ...sanaPeriods, ...karanPeriods].map(p => ['rentPeriods', p]),
    ...[...raviPayments, ...priyaPayments, ...arjunPayments, ...sanaPayments].map(p => ['rentPayments', p]),
    ...EXPENSES.map(e => ['expenses', e]),
    ...REPAIRS.map(r => ['repairs', r]),
  ];

  const batch = db.batch();
  for (const [col, { id, ...data }] of docs) batch.set(db.collection(col).doc(id), data);
  await batch.commit();

  console.log(`Seeded ${USERS.length} auth users and ${docs.length} documents into ${PROJECT_ID}.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
