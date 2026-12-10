import {
  CatalogConfigurationRow,
  UNDATED_YEAR,
  VehicleCatalog,
  generationYears,
  normaliseVehicleName,
} from './vehicle-catalog.util';

let seq = 0;
function row(
  make: [string, string],
  model: [string, string],
  generation: [string, string, number | null, number | null],
  config: Partial<Pick<CatalogConfigurationRow, 'trim' | 'engine' | 'transmission'>> & {
    id?: string;
  } = {},
): CatalogConfigurationRow {
  return {
    id: config.id ?? `cfg-${++seq}`,
    trim: config.trim ?? null,
    engine: config.engine ?? null,
    transmission: config.transmission ?? null,
    generation: {
      id: generation[0],
      name: generation[1],
      startYear: generation[2],
      endYear: generation[3],
      model: {
        id: model[0],
        name: model[1],
        make: { id: make[0], name: make[1] },
      },
    },
  };
}

const counts = (rows: CatalogConfigurationRow[], each = 1) =>
  new Map(rows.map((r) => [r.id, each]));

describe('normaliseVehicleName', () => {
  it('ignores case, accents, spaces and punctuation', () => {
    expect(normaliseVehicleName('Škoda')).toBe('skoda');
    expect(normaliseVehicleName('SKODA')).toBe('skoda');
    expect(normaliseVehicleName('Mercedes Benz')).toBe(
      normaliseVehicleName('Mercedes-Benz'),
    );
    expect(normaliseVehicleName('LX 570')).toBe(normaliseVehicleName('LX570'));
    expect(normaliseVehicleName('Citroën')).toBe('citroen');
  });
});

describe('generationYears', () => {
  it('lists every year of a closed range', () => {
    expect(generationYears(2015, 2018, 2026)).toEqual([2015, 2016, 2017, 2018]);
    expect(generationYears(2018, 2018, 2026)).toEqual([2018]);
  });

  it('reads a missing end year as still open, up to the current year', () => {
    expect(generationYears(2024, null, 2026)).toEqual([2024, 2025, 2026]);
  });

  it('returns nothing without a start year', () => {
    expect(generationYears(null, 2018, 2026)).toEqual([]);
    expect(generationYears(null, null, 2026)).toEqual([]);
  });

  it('treats an end before the start as a single year', () => {
    expect(generationYears(2018, 2012, 2026)).toEqual([2018]);
  });

  it('does not run past next model year or expand a mistyped range', () => {
    expect(generationYears(2025, 2099, 2026)).toEqual([2025, 2026, 2027]);
    expect(generationYears(1950, 2026, 2026)).toHaveLength(41);
    expect(generationYears(1800, 1801, 2026)).toEqual([]);
    expect(generationYears(2090, 2091, 2026)).toEqual([]);
  });
});

describe('VehicleCatalog', () => {
  it('lists only makes that have a configuration with parts', () => {
    const rows = [
      row(['m-toyota', 'Toyota'], ['mo-camry', 'Camry'], ['g1', '2018', 2018, 2018]),
      row(['m-lotus', 'Lotus'], ['mo-elise', 'Elise'], ['g2', '2005', 2005, 2005]),
    ];
    const partCounts = new Map([[rows[0].id, 58]]); // Lotus config: no parts
    const catalog = new VehicleCatalog(rows, partCounts, 2026);
    expect(catalog.makes()).toEqual([{ id: 'm-toyota', name: 'Toyota' }]);
    expect(catalog.models('m-lotus')).toBeNull();
  });

  it('merges spellings of one make and shows the one with the most parts', () => {
    const rows = [
      row(['m-kia-upper', 'KIA'], ['mo-rio-a', 'Rio'], ['g1', '2015', 2015, 2015]),
      row(['m-kia', 'Kia'], ['mo-rio-b', 'Rio'], ['g2', '2016', 2016, 2016]),
      row(['m-kia', 'Kia'], ['mo-sportage', 'Sportage'], ['g3', '2017', 2017, 2017]),
      row(['m-skoda-acc', 'Škoda'], ['mo-fabia-a', 'Fabia'], ['g4', '2012', 2012, 2012]),
      row(['m-skoda', 'Skoda'], ['mo-fabia-b', 'Fabia'], ['g5', '2013', 2013, 2013]),
      row(['m-skoda', 'Skoda'], ['mo-octavia', 'Octavia'], ['g6', '2014', 2014, 2014]),
      row(['m-vw', 'VW'], ['mo-golf-a', 'Golf'], ['g7', '2010', 2010, 2010]),
      row(['m-volkswagen', 'Volkswagen'], ['mo-golf-b', 'Golf'], ['g8', '2011', 2011, 2011]),
      row(['m-volkswagen', 'Volkswagen'], ['mo-polo', 'Polo'], ['g9', '2011', 2011, 2011]),
    ];
    const catalog = new VehicleCatalog(rows, counts(rows), 2026);
    expect(catalog.makes()).toEqual([
      { id: 'm-kia', name: 'Kia' },
      { id: 'm-skoda', name: 'Skoda' },
      { id: 'm-volkswagen', name: 'Volkswagen' },
    ]);
  });

  it('answers for a merged make whichever member id is asked for', () => {
    const rows = [
      row(['m-kia-upper', 'KIA'], ['mo-rio-a', 'Rio'], ['g1', '2015', 2015, 2015]),
      row(['m-kia', 'Kia'], ['mo-rio-b', 'Rio'], ['g2', '2016', 2016, 2016]),
      row(['m-kia', 'Kia'], ['mo-sportage', 'Sportage'], ['g3', '2017', 2017, 2017]),
    ];
    const catalog = new VehicleCatalog(rows, counts(rows), 2026);
    const viaLead = catalog.models('m-kia');
    expect(viaLead?.map((m) => m.name)).toEqual(['Rio', 'Sportage']);
    expect(catalog.models('m-kia-upper')).toEqual(viaLead);
  });

  it('merges spellings of one model and pools their years', () => {
    const rows = [
      row(['m-lexus', 'Lexus'], ['mo-lx-spaced', 'LX 570'], ['g1', '2008-2008', 2008, 2008]),
      row(['m-lexus', 'Lexus'], ['mo-lx', 'LX570'], ['g2', '2018', 2018, 2018]),
      row(['m-lexus', 'Lexus'], ['mo-lx', 'LX570'], ['g3', '2015-2021', 2015, 2021]),
    ];
    const catalog = new VehicleCatalog(rows, counts(rows), 2026);
    const models = catalog.models('m-lexus');
    expect(models).toEqual([{ id: 'mo-lx', name: 'LX570' }]);
    const expected = ['2021', '2020', '2019', '2018', '2017', '2016', '2015', '2008'];
    expect(catalog.years('mo-lx')?.map((y) => y.value)).toEqual(expected);
    expect(catalog.years('mo-lx-spaced')?.map((y) => y.value)).toEqual(expected);
  });

  it('does not merge different models of the same make', () => {
    const rows = [
      row(['m-toyota', 'Toyota'], ['mo-camry', 'Camry'], ['g1', '2018', 2018, 2018]),
      row(['m-toyota', 'Toyota'], ['mo-solara', 'Camry Solara'], ['g2', '2005', 2005, 2005]),
      row(['m-honda', 'Honda'], ['mo-h-camry', 'Camry'], ['g3', '2001', 2001, 2001]),
    ];
    const catalog = new VehicleCatalog(rows, counts(rows), 2026);
    expect(catalog.models('m-toyota')?.map((m) => m.name)).toEqual([
      'Camry',
      'Camry Solara',
    ]);
    // Same model name under another make stays with that make.
    expect(catalog.years('mo-camry')?.map((y) => y.value)).toEqual(['2018']);
    expect(catalog.years('mo-h-camry')?.map((y) => y.value)).toEqual(['2001']);
  });

  it('offers a configuration only under years its own generation covers', () => {
    const yearOnly = row(
      ['m-lexus', 'Lexus'],
      ['mo-lx', 'LX570'],
      ['g-2018', '2018', 2018, 2018],
      { id: 'cfg-year', engine: '5.7L V8', trim: 'Base Sport Utility 4-Door' },
    );
    const range = row(
      ['m-lexus', 'Lexus'],
      ['mo-lx', 'LX570'],
      ['g-range', '2015-2021', 2015, 2021],
      { id: 'cfg-range' },
    );
    const older = row(
      ['m-lexus', 'Lexus'],
      ['mo-lx', 'LX570'],
      ['g-2010', '2010', 2010, 2010],
      { id: 'cfg-2010' },
    );
    const partCounts = new Map([
      ['cfg-year', 12],
      ['cfg-range', 240],
      ['cfg-2010', 5],
    ]);
    const catalog = new VehicleCatalog([yearOnly, range, older], partCounts, 2026);

    const for2018 = catalog.configurations('mo-lx', '2018');
    // Most parts first, and each option is one stored configuration.
    expect(for2018?.map((c) => [c.id, c.partCount])).toEqual([
      ['cfg-range', 240],
      ['cfg-year', 12],
    ]);
    expect(for2018?.[0]).toMatchObject({
      generationId: 'g-range',
      generationName: '2015-2021',
      startYear: 2015,
      endYear: 2021,
      engine: null,
      trim: null,
    });
    expect(catalog.configurations('mo-lx', '2016')?.map((c) => c.id)).toEqual([
      'cfg-range',
    ]);
    expect(catalog.configurations('mo-lx', '2010')?.map((c) => c.id)).toEqual([
      'cfg-2010',
    ]);
    expect(catalog.configurations('mo-lx', '2012')).toEqual([]);
  });

  it('keeps configurations without a year reachable under their own entry', () => {
    const rows = [
      row(['m-nissan', 'Nissan'], ['mo-patrol', 'Patrol'], ['g1', 'Y62', null, null], {
        id: 'cfg-undated',
      }),
      row(['m-nissan', 'Nissan'], ['mo-patrol', 'Patrol'], ['g2', '2018', 2018, 2018], {
        id: 'cfg-2018',
      }),
    ];
    const catalog = new VehicleCatalog(rows, counts(rows), 2026);
    expect(catalog.years('mo-patrol')).toEqual([
      { value: '2018', label: '2018' },
      { value: UNDATED_YEAR, label: 'Year not listed' },
    ]);
    expect(
      catalog.configurations('mo-patrol', UNDATED_YEAR)?.map((c) => c.id),
    ).toEqual(['cfg-undated']);
    expect(catalog.configurations('mo-patrol', '2018')?.map((c) => c.id)).toEqual([
      'cfg-2018',
    ]);
  });

  it('returns null for ids it does not know and nothing for a malformed year', () => {
    const rows = [
      row(['m-toyota', 'Toyota'], ['mo-camry', 'Camry'], ['g1', '2018', 2018, 2018]),
    ];
    const catalog = new VehicleCatalog(rows, counts(rows), 2026);
    expect(catalog.models('nope')).toBeNull();
    expect(catalog.years('nope')).toBeNull();
    expect(catalog.configurations('nope', '2018')).toBeNull();
    expect(catalog.configurations('mo-camry', 'abc')).toEqual([]);
    expect(catalog.configurations('mo-camry', '2018.5')).toEqual([]);
  });

  it('sorts makes and models by name, numbers in order', () => {
    const rows = [
      row(['m-bmw', 'BMW'], ['mo-320', '320i'], ['g1', '2015', 2015, 2015]),
      row(['m-bmw', 'BMW'], ['mo-118', '118i'], ['g2', '2015', 2015, 2015]),
      row(['m-bmw', 'BMW'], ['mo-x5', 'X5'], ['g3', '2015', 2015, 2015]),
      row(['m-audi', 'audi'], ['mo-a6', 'A6'], ['g4', '2015', 2015, 2015]),
    ];
    const catalog = new VehicleCatalog(rows, counts(rows), 2026);
    expect(catalog.makes().map((m) => m.name)).toEqual(['audi', 'BMW']);
    expect(catalog.models('m-bmw')?.map((m) => m.name)).toEqual([
      '118i',
      '320i',
      'X5',
    ]);
    expect(catalog.makeCount).toBe(2);
    expect(catalog.configurationCount).toBe(4);
  });
});
