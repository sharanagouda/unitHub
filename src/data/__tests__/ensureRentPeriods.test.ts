import { calendarDate } from '@domain/dates';
import { ensureRentPeriods } from '../ensureRentPeriods';
import * as refs from '../refs';
import type { RentPeriodDoc } from '../schemas/rentPeriod';
import type { TenancyDoc } from '../schemas/tenancy';

jest.mock('../refs');

function fakeBatch() {
  return { set: jest.fn(), update: jest.fn(), delete: jest.fn(), commit: jest.fn(() => Promise.resolve()) };
}

function tenancy(over: Partial<TenancyDoc> = {}): TenancyDoc {
  return {
    id: 't1' as TenancyDoc['id'],
    ownerId: 'owner1' as TenancyDoc['ownerId'],
    unitId: 'unit1' as TenancyDoc['unitId'],
    tenantUserId: 'tenant1' as TenancyDoc['tenantUserId'],
    tenantName: 'Rahul',
    tenantPhone: '+919876543210',
    moveInDate: calendarDate('2026-01-01'),
    moveOutDate: null,
    status: 'active',
    rentRevisions: [{ effectiveFrom: calendarDate('2026-01-01'), rentPaise: 1_800_000 as never }],
    dueDay: 5,
    depositPaise: 5_400_000 as never,
    cycle: 'calendar-month',
    proration: 'full-month',
    createdAt: { toDate: () => new Date('2026-01-01') } as never,
    inviteToken: null,
    inviteSentAt: null,
    claimedAt: null,
    accessExpiresAt: null,
    ...over,
  };
}

const FIXED_TODAY = new Date('2026-03-15T00:00:00Z');

describe('ensureRentPeriods', () => {
  let batch: ReturnType<typeof fakeBatch>;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(FIXED_TODAY);
    batch = fakeBatch();
    jest.mocked(refs.newBatch).mockReturnValue(batch as unknown as ReturnType<typeof refs.newBatch>);
    jest.mocked(refs.rentPeriodDocRef).mockImplementation(
      id => ({ id, path: `rentPeriods/${id}` }) as unknown as ReturnType<typeof refs.rentPeriodDocRef>,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('writes nothing when every period up to today already exists', async () => {
    const t = tenancy({ moveInDate: calendarDate('2026-03-01') });
    const existing = [{ id: 't1_2026-03' }] as unknown as RentPeriodDoc[];

    await ensureRentPeriods(t, existing);

    expect(refs.newBatch).not.toHaveBeenCalled();
  });

  it('writes only the periods missing from what already exists', async () => {
    const t = tenancy({ moveInDate: calendarDate('2026-01-01') });

    await ensureRentPeriods(t, []);

    // Jan, Feb, Mar up to the fixed "today" (2026-03-15).
    expect(batch.set).toHaveBeenCalledTimes(3);
    expect(batch.commit).toHaveBeenCalled();
  });

  it('denormalizes ownerId/tenantUserId/accessExpiresAt from the tenancy onto each new period', async () => {
    const t = tenancy({
      moveInDate: calendarDate('2026-03-01'),
      ownerId: 'owner9' as TenancyDoc['ownerId'],
      tenantUserId: 'tenant9' as TenancyDoc['tenantUserId'],
      accessExpiresAt: { toDate: () => new Date('2027-03-15') } as never,
    });

    await ensureRentPeriods(t, []);

    expect(batch.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        ownerId: 'owner9',
        tenantUserId: 'tenant9',
        accessExpiresAt: t.accessExpiresAt,
        paidPaise: 0,
        status: 'pending',
      }),
    );
  });

  it('stops at moveOutDate, not today, for an ended tenancy', async () => {
    const t = tenancy({
      status: 'ended',
      moveInDate: calendarDate('2026-01-01'),
      moveOutDate: calendarDate('2026-01-31'),
    });

    await ensureRentPeriods(t, []);

    // Only January — "today" (2026-03-15) must not leak in.
    expect(batch.set).toHaveBeenCalledTimes(1);
    expect(batch.set).toHaveBeenCalledWith(expect.objectContaining({ id: 't1_2026-01' }), expect.anything());
  });
});
