import { NOTICE_SHOW_MAX, noticeRecipientOptions, noticeRecipients, noticeUnlinkedTenants, noticesToShow, sortNoticesNewestFirst } from '../notices';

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

describe('noticeRecipientOptions', () => {
  const named = [
    { id: 'u1', propertyId: 'p1', label: '101' },
    { id: 'u2', propertyId: 'p1', label: '102' },
    { id: 'u3', propertyId: 'p1', label: '201' },
    { id: 'u9', propertyId: 'p2', label: '901' },
  ];
  it('names each linked tenant with their units, once each, in unit order', () => {
    const tenancies = [
      { unitId: 'u3', status: 'active' as const, tenantUserId: 'b', tenantName: 'Neha' },
      { unitId: 'u1', status: 'active' as const, tenantUserId: 'a', tenantName: 'Ravi' },
      { unitId: 'u2', status: 'active' as const, tenantUserId: 'a', tenantName: 'Ravi' },
      { unitId: 'u2', status: 'active' as const, tenantUserId: null, tenantName: 'Unlinked' },
      { unitId: 'u9', status: 'active' as const, tenantUserId: 'c', tenantName: 'Elsewhere' },
    ];
    expect(noticeRecipientOptions('p1', tenancies, named)).toEqual([
      { tenantUserId: 'a', title: 'Ravi · 101, 102' },
      { tenantUserId: 'b', title: 'Neha · 201' },
    ]);
  });
});

describe('noticeUnlinkedTenants', () => {
  it("names the property's active tenants who haven't linked the app", () => {
    const named = [
      { id: 'u1', propertyId: 'p1', label: '101' },
      { id: 'u2', propertyId: 'p1', label: '102' },
      { id: 'u9', propertyId: 'p2', label: '901' },
    ];
    const tenancies = [
      { unitId: 'u1', status: 'active' as const, tenantUserId: 'a', tenantName: 'Ravi' },
      { unitId: 'u2', status: 'active' as const, tenantUserId: null, tenantName: 'Neha' },
      { unitId: 'u1', status: 'ended' as const, tenantUserId: null, tenantName: 'Old' },
      { unitId: 'u9', status: 'active' as const, tenantUserId: null, tenantName: 'Elsewhere' },
    ];
    expect(noticeUnlinkedTenants('p1', tenancies, named)).toEqual(['Neha · 102']);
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
