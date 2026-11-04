import { unitDocSchema } from '../unit';

function rawUnit(over: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    ownerId: 'owner1',
    propertyId: 'pr1',
    floorId: null,
    label: 'Room 101',
    meterId: null,
    status: 'active',
    ...over,
  };
}

describe('unitDocSchema', () => {
  it('parses a unit with no floor and no meter linked yet', () => {
    const parsed = unitDocSchema.parse(rawUnit());
    expect(parsed.floorId).toBeNull();
    expect(parsed.meterId).toBeNull();
  });

  it('parses a unit with both a floor and a meter set', () => {
    const parsed = unitDocSchema.parse(rawUnit({ floorId: 'fl1', meterId: 'm1' }));
    expect(parsed.floorId).toBe('fl1');
    expect(parsed.meterId).toBe('m1');
  });

  it('rejects a non-string, non-null floorId', () => {
    expect(() => unitDocSchema.parse(rawUnit({ floorId: 42 }))).toThrow();
  });

  it('rejects a non-string, non-null meterId', () => {
    expect(() => unitDocSchema.parse(rawUnit({ meterId: 42 }))).toThrow();
  });

  it('rejects an unknown status', () => {
    expect(() => unitDocSchema.parse(rawUnit({ status: 'deleted' }))).toThrow();
  });

  it('parses a unit with no bhkType at all — a doc that predates the field', () => {
    const parsed = unitDocSchema.parse(rawUnit());
    expect(parsed.bhkType).toBeUndefined();
  });

  it('parses a unit with a bhkType set', () => {
    const parsed = unitDocSchema.parse(rawUnit({ bhkType: '2 BHK' }));
    expect(parsed.bhkType).toBe('2 BHK');
  });

  it('rejects an empty-string bhkType', () => {
    expect(() => unitDocSchema.parse(rawUnit({ bhkType: '' }))).toThrow();
  });
});
