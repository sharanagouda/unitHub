import { floorDocSchema } from '../floor';

function rawFloor(over: Record<string, unknown> = {}) {
  return {
    id: 'fl1',
    ownerId: 'owner1',
    propertyId: 'pr1',
    label: 'Floor 1',
    status: 'active',
    ...over,
  };
}

describe('floorDocSchema', () => {
  it('parses a well-formed floor document', () => {
    const parsed = floorDocSchema.parse(rawFloor());
    expect(parsed.label).toBe('Floor 1');
  });

  it('rejects a missing propertyId', () => {
    const raw = rawFloor();
    delete (raw as Record<string, unknown>).propertyId;
    expect(() => floorDocSchema.parse(raw)).toThrow();
  });

  it('rejects an unknown status', () => {
    expect(() => floorDocSchema.parse(rawFloor({ status: 'deleted' }))).toThrow();
  });
});
