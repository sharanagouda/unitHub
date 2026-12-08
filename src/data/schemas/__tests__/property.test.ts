import { propertyDocSchema } from '../property';

function rawProperty(over: Record<string, unknown> = {}) {
  return {
    id: 'pr1',
    ownerId: 'owner1',
    name: 'Sunrise PG',
    addressLine: '12 MG Road',
    city: 'Bengaluru',
    status: 'active',
    ...over,
  };
}

describe('propertyDocSchema', () => {
  it('parses a well-formed property document', () => {
    const parsed = propertyDocSchema.parse(rawProperty());
    expect(parsed.name).toBe('Sunrise PG');
    expect(parsed.status).toBe('active');
  });

  it('rejects a missing city', () => {
    const raw = rawProperty();
    delete (raw as Record<string, unknown>).city;
    expect(() => propertyDocSchema.parse(raw)).toThrow();
  });

  it('rejects an unknown status', () => {
    expect(() => propertyDocSchema.parse(rawProperty({ status: 'deleted' }))).toThrow();
  });

  it('parses a property with no createdAt at all — a doc that predates the field', () => {
    const parsed = propertyDocSchema.parse(rawProperty());
    expect(parsed.createdAt).toBeUndefined();
  });

  it('parses a property with a createdAt timestamp set', () => {
    const createdAt = { toDate: () => new Date('2026-01-01') };
    const parsed = propertyDocSchema.parse(rawProperty({ createdAt }));
    expect(parsed.createdAt).toBe(createdAt);
  });

  it('parses a property with no country at all — a doc that predates the field', () => {
    const parsed = propertyDocSchema.parse(rawProperty());
    expect(parsed.country).toBeUndefined();
  });

  it('parses a property with a supported country code set', () => {
    const parsed = propertyDocSchema.parse(rawProperty({ country: 'US' }));
    expect(parsed.country).toBe('US');
  });

  it('rejects an unsupported country code', () => {
    expect(() => propertyDocSchema.parse(rawProperty({ country: 'FR' }))).toThrow();
  });
});
