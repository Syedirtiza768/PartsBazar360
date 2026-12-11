/**
 * The order in which a vehicle-and-part search gives ground: the vehicle is
 * the last thing dropped, and never silently. A brand read out of the search
 * follows the same order.
 */
import { browsePartsReadingQuery } from './reading-browse.util';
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

describe('browsePartsReadingQuery', () => {
  it('searches as typed when no vehicle is read', async () => {
    const { search, calls } = stubSearch({ anyVehicle: 5 });
    const result = await browsePartsReadingQuery(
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
    const result = await browsePartsReadingQuery(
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
    const oem = await browsePartsReadingQuery(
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
    const result = await browsePartsReadingQuery(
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
    const result = await browsePartsReadingQuery(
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
    const result = await browsePartsReadingQuery(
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
    const result = await browsePartsReadingQuery(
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
    const result = await browsePartsReadingQuery(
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
    const result = await browsePartsReadingQuery(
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
    await browsePartsReadingQuery(
      search,
      { q: 'nissan sunny door handle', vehicleConfigId: 'cfg-1' },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].vehicleScope).toBeUndefined();
  });

  it('searches as typed until the vehicle names are loaded', async () => {
    const { search, calls } = stubSearch({});
    const result = await browsePartsReadingQuery(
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
    const result = await browsePartsReadingQuery(
      search,
      { q: 'nissan sunny door handle' },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(result.searchFailed).toBe(true);
  });
});

describe('browsePartsReadingQuery with a brand', () => {
  /**
   * A stand-in search keyed by what scopes a request carries: 'V+B', 'V',
   * 'B' or 'none'. `helped` is what the spelling help finds inside the scopes.
   */
  function brandSearch(totals: Record<string, number>) {
    const calls: Call[] = [];
    const browseParts = async (options: Call) => {
      calls.push(options);
      const kind =
        [options.vehicleScope ? 'V' : '', options.brandScope ? 'B' : '']
          .filter(Boolean)
          .join('+') || 'none';
      const relaxing = options.relaxOnNoMatch !== false;
      const strict = totals[kind] ?? 0;
      const total = strict === 0 && relaxing ? (totals.helped ?? 0) : strict;
      return {
        items: total ? [{ id: 'p1' }] : [],
        total,
        totalRelation: 'eq',
        page: 1,
        limit: options.limit ?? 24,
        maxPage: 1,
        facets: {},
        ...(strict === 0 && relaxing
          ? {
              relaxed: total > 0,
              relaxation: {
                unknownTerms: [],
                alternatives: [{ query: 'brake pads', dropped: [], total: 9 }],
                ...(total > 0
                  ? { applied: { kind: 'corrected', query: 'brake pads' } }
                  : {}),
              },
            }
          : {}),
      } as any;
    };
    return { search: { browseParts }, calls };
  }

  it('searches the part inside the brand and reports the reading', async () => {
    const { search, calls } = brandSearch({ B: 12 });
    const result = await browsePartsReadingQuery(
      search,
      { q: 'brembo brake pads', condition: 'NEW' },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].q).toBe('brake pads');
    expect(calls[0].vehicleScope).toBeUndefined();
    expect(JSON.stringify(calls[0].brandScope.filter)).toContain('brembo');
    expect(calls[0].condition).toBe('NEW');
    expect(result.total).toBe(12);
    expect(result.vehicleReading).toBeUndefined();
    expect(result.brandReading).toEqual({
      typed: 'brembo brake pads',
      text: 'brake pads',
      part: 'brake pads',
      label: 'Brembo',
      brands: ['Brembo'],
      words: ['brembo'],
    });
    // The search clause is not part of what the buyer is sent.
    expect(JSON.stringify(result.brandReading)).not.toContain('match_phrase');
  });

  it('shows a brand typed alone as everything listed under it', async () => {
    const { search, calls } = brandSearch({ B: 1425 });
    const result = await browsePartsReadingQuery(
      search,
      { q: 'lemfoerder' },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].q).toBeUndefined();
    expect(result.total).toBe(1425);
    expect(result.brandReading).toMatchObject({
      label: 'Lemförder',
      text: '',
      part: '',
    });
  });

  it('searches a brand with nothing listed under it as words, as before', async () => {
    const { search, calls } = brandSearch({ B: 0, none: 0 });
    const result = await browsePartsReadingQuery(
      search,
      { q: 'philips' },
      lexicon,
    );
    expect(calls).toHaveLength(2);
    expect(calls[1].q).toBe('philips');
    expect(calls[1].brandScope).toBeUndefined();
    expect(result.brandReading).toBeUndefined();
  });

  it('reads the vehicle and the brand together', async () => {
    const { search, calls } = brandSearch({ 'V+B': 4 });
    const result = await browsePartsReadingQuery(
      search,
      { q: 'oem brembo brake pads for nissan sunny' },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].q).toBe('brake pads');
    expect(JSON.stringify(calls[0].vehicleScope.filter)).toContain(
      'sunny-2015',
    );
    expect(JSON.stringify(calls[0].brandScope.filter)).toContain('brembo');
    // The origin word still only orders the results.
    expect(JSON.stringify(calls[0].vehicleScope.boosts)).toContain('oem');
    expect(result.vehicleReading).toMatchObject({
      label: 'Nissan Sunny',
      // Without the vehicle: the brand and the part.
      text: 'brembo brake pads',
      preferredWords: ['oem'],
    });
    expect(result.brandReading).toMatchObject({
      label: 'Brembo',
      // Without the brand: the vehicle and the part.
      text: 'nissan sunny brake pads',
      part: 'brake pads',
    });
  });

  it('says nothing is listed under the brand and offers any brand', async () => {
    const { search, calls } = brandSearch({ B: 0, none: 310 });
    const result = await browsePartsReadingQuery(
      search,
      { q: 'dorman brake pads', condition: 'USED' },
      lexicon,
    );
    expect(result.total).toBe(0);
    expect(result.items).toEqual([]);
    expect(result.brandReading?.wider).toEqual([
      { label: 'Any brand', query: 'brake pads', total: 310 },
    ]);
    // Strict first, then one count. No other brand's parts are fetched.
    expect(calls).toHaveLength(2);
    expect(calls[0].relaxOnNoMatch).toBe(false);
    expect(calls[1]).toMatchObject({
      q: 'brake pads',
      condition: 'USED',
      limit: 1,
      includeFacets: false,
      relaxOnNoMatch: false,
    });
    expect(calls[1].brandScope).toBeUndefined();
  });

  it('with a vehicle, offers each thing that can be given up, with its count', async () => {
    const { search, calls } = brandSearch({ 'V+B': 0, V: 6, B: 31, none: 310 });
    const result = await browsePartsReadingQuery(
      search,
      { q: 'nissan sunny brembo brake pads' },
      lexicon,
    );
    expect(result.total).toBe(0);
    expect(result.vehicleReading?.wider).toBeUndefined();
    expect(result.brandReading?.wider).toEqual([
      {
        label: 'Any brand, for Nissan Sunny',
        query: 'nissan sunny brake pads',
        total: 6,
      },
      {
        label: 'Brembo, for any vehicle',
        query: 'brembo brake pads',
        total: 31,
      },
      { label: 'Any brand, for any vehicle', query: 'brake pads', total: 310 },
    ]);
    expect(calls).toHaveLength(4);
  });

  it('leaves out an offer that finds nothing', async () => {
    const { search } = brandSearch({ 'V+B': 0, V: 0, B: 31, none: 310 });
    const result = await browsePartsReadingQuery(
      search,
      { q: 'nissan sunny brembo brake pads' },
      lexicon,
    );
    expect(result.brandReading?.wider?.map((option) => option.query)).toEqual([
      'brembo brake pads',
      'brake pads',
    ]);
  });

  it('helps with the wording inside the brand when the part is listed nowhere', async () => {
    const { search, calls } = brandSearch({ B: 0, none: 0, helped: 7 });
    const result = await browsePartsReadingQuery(
      search,
      { q: 'brembo brake pds' },
      lexicon,
    );
    const last = calls[calls.length - 1];
    expect(last.relaxOnNoMatch).toBeUndefined();
    expect(JSON.stringify(last.brandScope.filter)).toContain('brembo');
    expect(result.total).toBe(7);
    expect(result.brandReading?.wider).toBeUndefined();
    // Offered searches are whole searches: the brand goes back on.
    expect(result.relaxation?.applied?.query).toBe('brembo brake pads');
    expect(result.relaxation?.alternatives[0].query).toBe('brembo brake pads');
  });

  it('falls back to the vehicle alone when nothing is under the brand for it or anywhere', async () => {
    const { search, calls } = brandSearch({ 'V+B': 0, B: 0, V: 3 });
    const result = await browsePartsReadingQuery(
      search,
      { q: 'nissan sunny philips' },
      lexicon,
    );
    expect(result.brandReading).toBeUndefined();
    expect(result.vehicleReading?.text).toBe('philips');
    const last = calls[calls.length - 1];
    expect(last.q).toBe('philips');
    expect(last.brandScope).toBeUndefined();
  });

  it('does not read a brand when one is already chosen in the filters', async () => {
    const { search, calls } = brandSearch({ none: 2 });
    const result = await browsePartsReadingQuery(
      search,
      { q: 'brembo brake pads', brand: 'BOSCH' },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].q).toBe('brembo brake pads');
    expect(calls[0].brandScope).toBeUndefined();
    expect(result.brandReading).toBeUndefined();
  });

  it('reads no brand when the buyer asked for exact words', async () => {
    const { search, calls } = brandSearch({ none: 2 });
    const result = await browsePartsReadingQuery(
      search,
      { q: 'brembo brake pads', includeSynonyms: false },
      lexicon,
    );
    expect(calls[0].q).toBe('brembo brake pads');
    expect(result.brandReading).toBeUndefined();
  });

  it('still reads a brand when the vehicle names are not loaded or a vehicle is chosen', async () => {
    const first = brandSearch({ B: 5 });
    const noNames = await browsePartsReadingQuery(
      first.search,
      { q: 'brembo brake pads' },
      null,
    );
    expect(noNames.brandReading?.label).toBe('Brembo');
    const second = brandSearch({ B: 5 });
    const picked = await browsePartsReadingQuery(
      second.search,
      { q: 'brembo brake pads', vehicleConfigId: 'cfg-1' },
      lexicon,
    );
    expect(picked.brandReading?.label).toBe('Brembo');
    expect(second.calls[0].vehicleConfigId).toBe('cfg-1');
  });

  it('reports a failed search as it is', async () => {
    const calls: Call[] = [];
    const search = {
      browseParts: async (options: Call) => {
        calls.push(options);
        return { items: [], total: 0, searchFailed: true, facets: {} } as any;
      },
    };
    const result = await browsePartsReadingQuery(
      search,
      { q: 'brembo brake pads' },
      lexicon,
    );
    expect(calls).toHaveLength(1);
    expect(result.searchFailed).toBe(true);
    expect(result.brandReading?.wider).toBeUndefined();
  });
});
