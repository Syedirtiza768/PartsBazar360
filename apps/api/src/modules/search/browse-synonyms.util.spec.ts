import { analyseSynonyms, displayVariants } from './browse-synonyms.util';

const variantsOf = (q: string, term: string) =>
  analyseSynonyms(q).segments.find((segment) => segment.term === term)
    ?.variants ?? [];

describe('analyseSynonyms', () => {
  it('finds regional names for the same part', () => {
    expect(variantsOf('bonnet audi a6', 'bonnet')).toContain('hood');
    expect(variantsOf('hood audi a6', 'hood')).toContain('bonnet');
    expect(variantsOf('tyre pressure sensor', 'tyre')).toEqual(['tire']);
    expect(variantsOf('silencer', 'silencer')).toContain('muffler');
    expect(variantsOf('windscreen', 'windscreen')).toEqual(['windshield']);
    expect(variantsOf('gearbox mount', 'gearbox')).toEqual(['transmission']);
  });

  it('keeps the other words of the query as they are', () => {
    expect(analyseSynonyms('bonnet audi a6').rest).toEqual(['audi', 'a6']);
    expect(analyseSynonyms('Number-Plate light, BMW').rest).toEqual(['bmw']);
  });

  it('reads the longest phrase, so a wing mirror is a mirror and not a wing', () => {
    const analysis = analyseSynonyms('wing mirror range rover');
    expect(analysis.segments.map((s) => s.term)).toEqual([
      'wing mirror',
      'range rover',
    ]);
    expect(variantsOf('wing mirror range rover', 'wing mirror')).toEqual(
      expect.arrayContaining(['side mirror', 'door mirror']),
    );
    expect(variantsOf('wing mirror range rover', 'wing mirror')).not.toContain(
      'fender',
    );
  });

  it('covers every spelling of a number plate light', () => {
    const variants = variantsOf('number plate light', 'number plate light');
    expect(variants).toEqual(
      expect.arrayContaining([
        'license plate light',
        'licence plate light',
        'license plate lamp',
        'number plate lamp',
      ]),
    );
    expect(analyseSynonyms('number plate light').rest).toEqual([]);
  });

  it('joins and splits run-together words', () => {
    expect(variantsOf('landcruiser headlight', 'landcruiser')).toEqual([
      'land cruiser',
    ]);
    expect(variantsOf('land cruiser bumper', 'land cruiser')).toEqual([
      'landcruiser',
    ]);
    expect(variantsOf('lemforder controlarm', 'controlarm')).toContain(
      'control arm',
    );
    expect(variantsOf('headlight', 'headlight')).toEqual(
      expect.arrayContaining(['headlamp', 'head lamp', 'head light']),
    );
  });

  it('links a phrase only to its own run-together form, not to other aliases', () => {
    // The make table lists both as aliases of Land Rover; they are not the
    // same words.
    expect(variantsOf('range rover grille', 'range rover')).toEqual([
      'rangerover',
    ]);
    expect(variantsOf('land rover grille', 'land rover')).toEqual([
      'landrover',
    ]);
  });

  it('does not run a model name with a number together', () => {
    expect(
      analyseSynonyms('lexus is 250 bumper').segments.map((s) => s.term),
    ).toEqual([]);
  });

  it('expands an ambiguous word outwards but never pulls it in', () => {
    // A buyer who types "damper" may mean a shock absorber...
    expect(variantsOf('damper bmw x5', 'damper')).toContain('shock absorber');
    // ...but "shock absorber" must not add vibration dampers and gas struts.
    const fromShock = variantsOf('shock absorber', 'shock absorber');
    expect(fromShock).toContain('shock');
    expect(fromShock).not.toContain('damper');
    expect(fromShock).not.toContain('strut');
    // "boot" finds trunks; "trunk" does not find CV boots.
    expect(variantsOf('boot lid mercedes', 'boot')).toContain('trunk');
    expect(variantsOf('trunk lid', 'trunk')).not.toContain('boot');
    expect(variantsOf('fender', 'fender')).not.toContain('wing');
    expect(variantsOf('brake disc', 'brake disc')).not.toContain('rotor');
    expect(variantsOf('brake disc', 'brake disc')).toContain('brake rotor');
    expect(variantsOf('catalytic converter', 'catalytic converter')).not.toContain(
      'cat',
    );
  });

  it('leaves a query with no known equivalents alone', () => {
    expect(analyseSynonyms('bmw x5 bumper')).toEqual({
      segments: [],
      rest: ['bmw', 'x5', 'bumper'],
    });
    expect(analyseSynonyms('')).toEqual({ segments: [], rest: [] });
  });

  it('expands at most three phrases and skips very long queries', () => {
    const many = analyseSynonyms('hood trunk fender windshield tyre');
    expect(many.segments).toHaveLength(3);
    expect(many.rest).toEqual(['windshield', 'tyre']);
    const long = analyseSynonyms(
      'hood a b c d e f g h i j k l m n o p'.split(' ').join(' '),
    );
    expect(long.segments).toEqual([]);
  });

  it('does not list a phrase twice', () => {
    expect(analyseSynonyms('hood hood latch').segments).toHaveLength(1);
  });
});

describe('displayVariants', () => {
  it('hides run-together spellings when the spaced form is listed', () => {
    const [segment] = analyseSynonyms('brake pad').segments;
    expect(segment.variants).toContain('brakepads');
    const shown = displayVariants(segment);
    expect(shown).toEqual(expect.arrayContaining(['brake pads', 'disc pad']));
    expect(shown).not.toContain('brakepads');
    expect(shown).not.toContain('brakepad');
  });

  it('keeps the spaced form when the buyer typed the run-together one', () => {
    const [segment] = analyseSynonyms('controlarm').segments;
    expect(displayVariants(segment)).toContain('control arm');
  });
});
