import { meterDocSchema } from '../meter';

function rawMeter(over: Record<string, unknown> = {}) {
  return {
    id: 'm1',
    ownerId: 'owner1',
    propertyId: 'pr1',
    rrNumber: 'RR-12345',
    status: 'active',
    ...over,
  };
}

describe('meterDocSchema', () => {
  it('parses a well-formed meter document with no label', () => {
    const parsed = meterDocSchema.parse(rawMeter());
    expect(parsed.rrNumber).toBe('RR-12345');
    expect(parsed).not.toHaveProperty('label');
  });

  it('parses a meter with a label present', () => {
    const parsed = meterDocSchema.parse(rawMeter({ label: '2nd floor common meter' }));
    expect(parsed.label).toBe('2nd floor common meter');
  });

  it('rejects an empty rrNumber', () => {
    expect(() => meterDocSchema.parse(rawMeter({ rrNumber: '' }))).toThrow();
  });

  it('rejects an unknown status', () => {
    expect(() => meterDocSchema.parse(rawMeter({ status: 'deleted' }))).toThrow();
  });
});
