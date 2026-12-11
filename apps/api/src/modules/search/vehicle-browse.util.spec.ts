/**
 * The order in which a vehicle-and-part search gives ground: the vehicle is
 * the last thing dropped, and never silently.
 */
import { browsePartsReadingVehicle } from './vehicle-browse.util';
import { VehicleLexicon } from './query/vehicle-reading.util';

const lexicon = new VehicleLexicon([
  {
    name: 'Nissan',
    models: [
      {
        name: 'Sunny',
        configurations: [{ id: 'sunny-2015', startYear: 2015, endYear: 2015 }],
      },
    ],
  },
]);

type Call = Record<string, any>;

/** A stand-in search: `totals` decides what each kind of request finds. */
function stubSearch(totals: {
  model?: number;
  make?: number;
  anyVehicle?: number;
  helped?: number;
  failed?: boolean;
}) {
  const calls: Call[] = [];
  const browseParts = async (options: Call) => {
    calls.push(options);
    const scope = JSON.stringify(options.vehicleScope ?? null);
    const kind = !options.vehicleScope
      ? 'anyVehicle'
      : scope.includes('sunny-2015')
        ? 'model'
        : 'make';
    const relaxing = options.relaxOnNoMatch !== false;
    const total =
      kind === 'model' && relaxing
        ? (totals.helped ?? 0)
        : ((totals as any)[kind] ?? 0);
    return {
      items: total ? [{ id: 'p1' }] : [],
      total,
      totalRelation: 'eq',
      page: 1,
      limit: options.limit ?? 24,
      maxPage: 1,
      facets: {},
      relaxed: kind === 'model' && relaxing && total > 0,
      ...(totals.failed ? { searchFailed: true } : {}),
    } as any;
  };
  return { search: { browseParts }, calls };
}

describe('browsePartsReadingVehicle', () => {
  it('searches as typed when no vehicle is read', async () => {
    const { search, calls } = stubSearch({ anyVehicle: 5 });
    const result = await browsePartsReadingVehicle(
      search,
      { q: 'door handle' },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].q).toBe('door handle');
    expect(calls[0].vehicleScope).toBeUndefined();
    expect(result.vehicleReading).toBeUndefined();
  });

  it('searches the part inside the vehicle and reports the reading', async () => {
    const { search, calls } = stubSearch({ model: 3 });
    const result = await browsePartsReadingVehicle(
      search,
      { q: 'nissan sunny door handle', condition: 'USED', sort: 'price_asc' },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].q).toBe('door handle');
    expect(JSON.stringify(calls[0].vehicleScope.filter)).toContain(
      'sunny-2015',
    );
    // The buyer's own filters and sort are untouched.
    expect(calls[0].condition).toBe('USED');
    expect(calls[0].sort).toBe('price_asc');
    expect(result.total).toBe(3);
    expect(result.vehicleReading).toEqual({
      typed: 'nissan sunny door handle',
      text: 'door handle',
      label: 'Nissan Sunny',
      make: 'Nissan',
      model: 'Sunny',
      words: ['nissan', 'sunny'],
      yearIsPreference: false,
    });
    // Words that only order results are reported when there are any.
    const oem = await browsePartsReadingVehicle(
      search,
      { q: 'oem nissan sunny door handle' },
      lexicon,
    );
    expect(oem.vehicleReading?.text).toBe('door handle');
    expect(oem.vehicleReading?.preferredWords).toEqual(['oem']);
    // The search clause is not part of what the buyer is sent.
    expect(JSON.stringify(result.vehicleReading)).not.toContain('fitments');
  });

  it('says nothing is listed for the vehicle and offers the make and any vehicle', async () => {
    const { search, calls } = stubSearch({
      model: 0,
      make: 14,
      anyVehicle: 1253,
    });
    const result = await browsePartsReadingVehicle(
      search,
      { q: 'nissan sunny door handle', condition: 'USED' },
      lexicon,
    );
    expect(result.total).toBe(0);
    expect(result.items).toEqual([]);
    expect(result.relaxed).toBe(false);
    expect(result.vehicleReading?.wider).toEqual([
      { label: 'Nissan', query: 'nissan door handle', total: 14 },
      { label: 'any vehicle', query: 'door handle', total: 1253 },
    ]);
    // Three requests, none of them allowed to loosen the words, and the
    // counts keep the buyer's filter.
    expect(calls).toHaveLength(3);
    expect(calls.every((call) => call.relaxOnNoMatch === false)).toBe(true);
    expect(calls.every((call) => call.condition === 'USED')).toBe(true);
    expect(calls[1].includeFacets).toBe(false);
  });

  it('offers only what has parts', async () => {
    const { search } = stubSearch({ model: 0, make: 0, anyVehicle: 7 });
    const result = await browsePartsReadingVehicle(
      search,
      { q: 'nissan sunny door handle' },
      lexicon,
    );
    expect(result.vehicleReading?.wider).toEqual([
      { label: 'any vehicle', query: 'door handle', total: 7 },
    ]);
  });

  it('falls back to spelling help, still inside the vehicle, when the part is listed nowhere', async () => {
    const { search, calls } = stubSearch({
      model: 0,
      make: 0,
      anyVehicle: 0,
      helped: 2,
    });
    const result = await browsePartsReadingVehicle(
      search,
      { q: 'nissan sunny dor handel' },
      lexicon,
    );
    expect(calls).toHaveLength(4);
    const last = calls[3];
    expect(last.relaxOnNoMatch).toBeUndefined();
    expect(JSON.stringify(last.vehicleScope.filter)).toContain('sunny-2015');
    expect(result.total).toBe(2);
    expect(result.relaxed).toBe(true);
    expect(result.vehicleReading?.wider).toBeUndefined();
    expect(result.vehicleReading?.label).toBe('Nissan Sunny');
  });

  it('with a make alone, tries a shorter search inside the make before leaving it', async () => {
    // "red nissan oil filter": no title has all three words.
    const calls: any[] = [];
    const search = {
      browseParts: async (options: any) => {
        calls.push(options);
        const relaxing = options.relaxOnNoMatch !== false;
        const total = options.vehicleScope && relaxing ? 6 : 0;
        return {
          items: [],
          total,
          totalRelation: 'eq',
          page: 1,
          limit: 24,
          maxPage: 1,
          facets: {},
          relaxed: total > 0,
        } as any;
      },
    };
    const result = await browsePartsReadingVehicle(
      search,
      { q: 'red nissan oil filter' },
      lexicon,
    );
    // One request, with the usual help allowed, still scoped to the make.
    expect(calls).toHaveLength(1);
    expect(calls[0].q).toBe('red oil filter');
    expect(calls[0].relaxOnNoMatch).toBeUndefined();
    expect(calls[0].vehicleScope).toBeDefined();
    expect(result.total).toBe(6);
    expect(result.vehicleReading?.label).toBe('Nissan');
    expect(result.vehicleReading?.wider).toBeUndefined();
  });

  it('offers shorter searches as whole searches, vehicle included', async () => {
    const search = {
      browseParts: async (options: any) =>
        ({
          items: [],
          total: 0,
          totalRelation: 'eq',
          page: 1,
          limit: 24,
          maxPage: 1,
          facets: {},
          relaxed: false,
          ...(options.vehicleScope && options.relaxOnNoMatch !== false
            ? {
                relaxation: {
                  unknownTerms: [],
                  alternatives: [{ query: 'oil filter', total: 5 }],
                },
              }
            : {}),
        }) as any,
    };
    const result = await browsePartsReadingVehicle(
      search,
      { q: 'red nissan oil filter' },
      lexicon,
    );
    expect(result.relaxation?.alternatives).toEqual([
      { query: 'nissan oil filter', total: 5 },
    ]);
    // Those keep the make, so leaving the make is not offered beside them.
    expect(result.vehicleReading?.wider).toBeUndefined();
  });

  it('does not read a vehicle when the buyer asked for exact words', async () => {
    const { search, calls } = stubSearch({ anyVehicle: 0 });
    const result = await browsePartsReadingVehicle(
      search,
      { q: 'nissan sunny door handle', includeSynonyms: false },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].q).toBe('nissan sunny door handle');
    expect(result.vehicleReading).toBeUndefined();
  });

  it('does not read a vehicle when one is already chosen in the picker', async () => {
    const { search, calls } = stubSearch({});
    await browsePartsReadingVehicle(
      search,
      { q: 'nissan sunny door handle', vehicleConfigId: 'cfg-1' },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].vehicleScope).toBeUndefined();
  });

  it('searches as typed until the vehicle names are loaded', async () => {
    const { search, calls } = stubSearch({});
    const result = await browsePartsReadingVehicle(
      search,
      { q: 'nissan sunny door handle' },
      null,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].q).toBe('nissan sunny door handle');
    expect(result.vehicleReading).toBeUndefined();
  });

  it('reports a failed search as failed, without offering alternatives', async () => {
    const { search, calls } = stubSearch({ model: 0, failed: true });
    const result = await browsePartsReadingVehicle(
      search,
      { q: 'nissan sunny door handle' },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(result.searchFailed).toBe(true);
  });
});
