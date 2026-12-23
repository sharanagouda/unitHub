import { NOTICE_SHOW_MAX, noticeRecipients, noticesToShow, sortNoticesNewestFirst } from '../notices';

const units = [
  { id: 'u1', propertyId: 'p1' },
  { id: 'u2', propertyId: 'p1' },
  { id: 'u3', propertyId: 'p2' },
];

describe('noticeRecipients', () => {
  it("is the linked tenants of the property's active tenancies, once each", () => {
    const tenancies = [
      { unitId: 'u1', status: 'active' as const, tenantUserId: 'a' },
      { unitId: 'u2', status: 'active' as const, tenantUserId: 'a' }, // same person, two flats
      { unitId: 'u2', status: 'active' as const, tenantUserId: null }, // not linked yet
      { unitId: 'u1', status: 'ended' as const, tenantUserId: 'old' }, // moved out
      { unitId: 'u3', status: 'active' as const, tenantUserId: 'other' }, // another property
    ];
    expect(noticeRecipients('p1', tenancies, units)).toEqual(['a']);
  });

  it('is empty when nobody in the property has linked the app', () => {
    expect(noticeRecipients('p1', [{ unitId: 'u1', status: 'active', tenantUserId: null }], units)).toEqual([]);
  });
});

describe('noticesToShow', () => {
  const now = new Date('2026-12-23T10:00:00Z');
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

  it('keeps the last 30 days, newest first, and a just-posted one at the top', () => {
    const shown = noticesToShow(
      [
        { id: 'old', createdAt: daysAgo(31) },
        { id: 'week', createdAt: daysAgo(7) },
        { id: 'pending', createdAt: null },
        { id: 'today', createdAt: daysAgo(0) },
      ],
      now,
    );
    expect(shown.map(n => n.id)).toEqual(['pending', 'today', 'week']);
  });

  it(`shows at most ${NOTICE_SHOW_MAX}`, () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, createdAt: daysAgo(i) }));
    expect(noticesToShow(many, now).map(n => n.id)).toEqual(['n0', 'n1', 'n2', 'n3', 'n4']);
  });
});

describe('sortNoticesNewestFirst', () => {
  it('does not mutate its input', () => {
    const input = [{ createdAt: new Date(1) }, { createdAt: new Date(2) }];
    sortNoticesNewestFirst(input);
    expect(input[0]?.createdAt.getTime()).toBe(1);
  });
});
