/**
 * Reading a product brand out of a search: which words are the brand, what is
 * left as the part, and which listings the brand covers.
 */
import { readBrandQuery } from './brand-reading.util';
import { PRODUCT_BRANDS } from './product-brands';
import {
  MAKE_LOOKUP,
  MODEL_LOOKUP,
  SYNONYM_INDEX,
} from './automotive-vocabulary';
import { vehicleKey } from './vehicle-reading.util';

const scopeOf = (typed: string) =>
  JSON.stringify(readBrandQuery(typed)?.scope.filter ?? null);

describe('readBrandQuery', () => {
  it('reads the brand and leaves the part', () => {
    const reading = readBrandQuery('brembo brake pads');
    expect(reading).toMatchObject({
      typed: 'brembo brake pads',
      text: 'brake pads',
      brands: ['Brembo'],
      label: 'Brembo',
      words: ['brembo'],
      preferredWords: [],
    });
  });

  it('reads the brand wherever it is typed, in any letter case', () => {
    expect(readBrandQuery('Brake Pads BREMBO')).toMatchObject({
      text: 'Brake Pads',
      words: ['BREMBO'],
    });
    expect(readBrandQuery('front Bosch wiper')?.text).toBe('front wiper');
  });

  it('drops the joining words left beside the brand', () => {
    expect(readBrandQuery('brake pads by brembo')?.text).toBe('brake pads');
    expect(readBrandQuery('filter from mann for the engine')?.text).toBe(
      'filter engine',
    );
  });

  it('reads a brand typed on its own', () => {
    const reading = readBrandQuery('lemfoerder');
    expect(reading).toMatchObject({ text: '', label: 'Lemförder' });
  });

  it('reads every reviewed spelling as the same brand', () => {
    for (const typed of ['lemforder', 'Lemförder', 'LEMFOERDER']) {
      expect(readBrandQuery(`${typed} control arm`)).toMatchObject({
        label: 'Lemförder',
        text: 'control arm',
      });
    }
    // The index does not fold accents: each stored spelling is looked for.
    const scope = scopeOf('lemfoerder control arm');
    for (const listed of ['lemforder', 'lemförder', 'lemfoerder']) {
      expect(scope).toContain(`"query":"${listed}"`);
    }
  });

  it('reads a brand written as one word, two words or with a hyphen', () => {
    for (const typed of ['mann filter', 'mann-filter', 'mannfilter', 'mann']) {
      expect(readBrandQuery(`${typed} oil`)).toMatchObject({
        label: 'Mann-Filter',
        text: 'oil',
      });
    }
    expect(readBrandQuery('ac delco battery')?.label).toBe('ACDelco');
  });

  it('prefers the longer name: "febi bilstein" is Febi, not Bilstein', () => {
    expect(readBrandQuery('febi bilstein control arm')).toMatchObject({
      label: 'Febi',
      words: ['febi bilstein'],
      text: 'control arm',
    });
    expect(readBrandQuery('bilstein shock absorber')?.label).toBe('Bilstein');
  });

  it('keeps Febi Bilstein listings out of a Bilstein search', () => {
    const filter = readBrandQuery('bilstein shock absorber')!.scope.filter;
    expect(JSON.stringify(filter.bool.must_not)).toContain('febi bilstein');
    expect(JSON.stringify(filter.bool.must)).toContain('"query":"bilstein"');
  });

  it('covers the brand field and the title', () => {
    const scope = scopeOf('bosch alternator');
    expect(scope).toContain('{"match_phrase":{"brand":{"query":"bosch"');
    expect(scope).toContain('{"match_phrase":{"title":{"query":"bosch"');
    // The misspelling mapped to Bosch at import is covered too.
    expect(scope).toContain('"query":"bosh"');
  });

  it('reads two brands as alternatives, like the brand filter', () => {
    const reading = readBrandQuery('bosch brembo brake pads');
    expect(reading).toMatchObject({
      brands: ['Bosch', 'Brembo'],
      label: 'Bosch or Brembo',
      words: ['bosch', 'brembo'],
      text: 'brake pads',
    });
    const filter = reading!.scope.filter;
    expect(filter.bool.minimum_should_match).toBe(1);
    expect(filter.bool.should).toHaveLength(2);
  });

  it('lets origin words order the results instead of requiring them', () => {
    const reading = readBrandQuery('genuine bosch alternator');
    expect(reading).toMatchObject({
      text: 'alternator',
      preferredWords: ['genuine'],
    });
    expect(JSON.stringify(reading!.scope.boosts)).toContain(
      '"title":"genuine"',
    );
    expect(JSON.stringify(reading!.scope.filter)).not.toContain('genuine');
  });

  it('searches an origin word as text when it is all that is left', () => {
    expect(readBrandQuery('genuine bosch')).toMatchObject({
      text: 'genuine',
      preferredWords: [],
    });
  });

  it('reads nothing when no reviewed brand is typed', () => {
    for (const typed of [
      'brake pads',
      // A vehicle make is read as the vehicle, not here.
      'toyota oil filter',
      // Also a Bentley and a Lincoln model, so it is not on the list.
      'continental gt bumper',
      'engine mount',
      'unbranded wiper',
      // The brand is one word of a longer one.
      'bosche pump',
      '',
    ]) {
      expect(readBrandQuery(typed)).toBeNull();
    }
  });

  it('leaves a search with a part number alone', () => {
    expect(readBrandQuery('bosch 0986479A01')).toBeNull();
    expect(readBrandQuery('lemforder 31126775967')).toBeNull();
  });
});

describe('the reviewed brand list', () => {
  const forms = PRODUCT_BRANDS.flatMap((brand) =>
    brand.typed.map((typed) => ({ brand: brand.name, typed })),
  );

  it('has no typed form that is a vehicle make, a model or a part name', () => {
    for (const { typed } of forms) {
      expect(MAKE_LOOKUP.has(typed)).toBe(false);
      expect(MODEL_LOOKUP.has(typed)).toBe(false);
      expect(SYNONYM_INDEX.has(typed)).toBe(false);
    }
  });

  it('gives each typed form to one brand only', () => {
    const owner = new Map<string, string>();
    for (const { brand, typed } of forms) {
      const key = typed.split(' ').map(vehicleKey).join(' ');
      expect(owner.get(key) ?? brand).toBe(brand);
      owner.set(key, brand);
    }
  });

  it('writes typed forms in lower case without accents', () => {
    for (const { typed } of forms) {
      expect(typed).toBe(typed.toLowerCase().trim());
      expect(typed).toMatch(/^[a-z0-9 ]+$/);
    }
  });
});
