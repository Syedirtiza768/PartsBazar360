/**
 * What `browseParts` does when the query as typed matches nothing.
 *
 * The stub answers each request from a small "catalogue": how many listings a
 * query finds when every word is required, how many mention a single word,
 * and what the term suggester offers. Counts are the live ones from
 * 2026-12-10 where a real query is used.
 */
import { OpenSearchService } from './opensearch.service';

interface Catalogue {
  /** Listings matching a whole query (all words). Missing = 0. */
  queries?: Record<string, number>;
  /** Listings mentioning one word. Missing = 0. */
  words?: Record<string, number>;
  /** Suggester options per word: [text, freq, score]. */
  spelling?: Record<string, Array<[string, number, number]>>;
  /** Totals for the typed query without the vehicle / without filters. */
  withoutVehicle?: number;
  withoutFilters?: number;
  /** Throw on the Nth request (0-based). */
  failAt?: number;
}

/** The text of the descriptive clause inside a query built by `clauseFor`. */
function textOf(clause: any): string {
  return clause?.bool?.should?.find((c: any) => c.multi_match)?.multi_match
    ?.query;
}

function stubService(catalogue: Catalogue) {
  const calls: Array<{ kind: string; body: any }> = [];
  const service = new OpenSearchService();
  jest.spyOn((service as any).logger, 'warn').mockImplementation(() => {});
  jest.spyOn((service as any).logger, 'error').mockImplementation(() => {});
  (service as any).client = {
    search: async ({ body }: any) => {
      if (catalogue.failAt === calls.length) {
        calls.push({ kind: 'failed', body });
        throw new Error('index unavailable');
      }
      if (body.suggest) {
        calls.push({ kind: 'words', body });
        const filters = body.aggs.all.aggs.visible.aggs.terms.filters.filters;
        const buckets: Record<string, any> = {};
        for (const [key, clause] of Object.entries<any>(filters)) {
          buckets[key] = {
            doc_count: catalogue.words?.[clause.multi_match.query] ?? 0,
          };
        }
        const suggest = Object.entries(catalogue.spelling ?? {}).map(
          ([text, list]) => ({
            text,
            options: list.map(([option, freq, score]) => ({
              text: option,
              freq,
              score,
            })),
          }),
        );
        return {
          body: {
            hits: { hits: [] },
            aggregations: { all: { visible: { terms: { buckets } } } },
            suggest: { spelling: suggest },
          },
        };
      }
      if (body.query?.match_none) {
        calls.push({ kind: 'candidates', body });
        const aggs = body.aggs.all.aggs;
        const buckets: Record<string, any> = {};
        const filters = aggs.scoped?.aggs.candidates.filters.filters ?? {};
        for (const [key, clause] of Object.entries<any>(filters)) {
          buckets[key] = {
            doc_count: catalogue.queries?.[textOf(clause)] ?? 0,
          };
        }
        return {
          body: {
            hits: { hits: [] },
            aggregations: {
              all: {
                scoped: { candidates: { buckets } },
                ...(aggs.withoutVehicle
                  ? {
                      withoutVehicle: {
                        doc_count: catalogue.withoutVehicle ?? 0,
                      },
                    }
                  : {}),
                ...(aggs.withoutFilters
                  ? {
                      withoutFilters: {
                        doc_count: catalogue.withoutFilters ?? 0,
                      },
                    }
                  : {}),
              },
            },
          },
        };
      }
      calls.push({ kind: 'search', body });
      const text = textOf(body.query.bool.must[0]);
      const total = catalogue.queries?.[text] ?? 0;
      return {
        body: {
          hits: { total: { value: total, relation: 'eq' }, hits: [] },
          aggregations: {},
        },
      };
    },
  };
  return { service, calls };
}

const kinds = (calls: Array<{ kind: string }>) => calls.map((c) => c.kind);

describe('browseParts when the typed query matches nothing', () => {
  it('fixes a spelling the catalogue does not know and says so', async () => {
    const { service, calls } = stubService({
      queries: { 'headlight toyota': 13, toyota: 1549 },
      words: { toyota: 1549 },
      spelling: { hedlight: [['headlight', 1078, 0.88]] },
    });
    const result = await service.browseParts({ q: 'hedlight toyota' });

    expect(kinds(calls)).toEqual(['search', 'words', 'candidates', 'search']);
    expect(textOf(calls[3].body.query.bool.must[0])).toBe('headlight toyota');
    expect(result.total).toBe(13);
    expect(result.relaxed).toBe(true);
    expect(result.relaxation).toEqual({
      applied: {
        kind: 'spelling',
        query: 'headlight toyota',
        corrections: [{ from: 'hedlight', to: 'headlight' }],
      },
      unknownTerms: ['hedlight'],
      alternatives: [],
    });
  });

  it('offers choices when the spelling fix still finds nothing', async () => {
    // Live: "nissan patrol headlight" has no listing either (they say
    // "headlamp"). Showing all 28 Nissan Patrol parts would answer a
    // different question, so nothing is applied and the buyer chooses.
    const { service, calls } = stubService({
      queries: { 'nissan patrol': 28, 'nissan headlight': 19 },
      words: { nissan: 1301, patrol: 31 },
      spelling: { hedlight: [['headlight', 1078, 0.88]] },
    });
    const result = await service.browseParts({ q: 'nissan patrol hedlight' });

    expect(kinds(calls)).toEqual(['search', 'words', 'candidates']);
    expect(result.total).toBe(0);
    expect(result.relaxed).toBe(false);
    expect(result.relaxation).toEqual({
      unknownTerms: ['hedlight'],
      alternatives: [
        { query: 'nissan patrol', dropped: ['hedlight'], total: 28 },
        { query: 'nissan headlight', dropped: ['patrol'], total: 19 },
      ],
    });
  });

  it('leaves out a word no listing mentions when the rest carries the query', async () => {
    const { service, calls } = stubService({
      queries: { 'bmw x5': 1360 },
      words: { bmw: 9659, x5: 1678 },
    });
    const result = await service.browseParts({ q: 'bmw x5 zzgasket' });

    expect(result.total).toBe(1360);
    expect(result.relaxed).toBe(true);
    expect(result.relaxation?.applied).toEqual({
      kind: 'dropped',
      query: 'bmw x5',
      dropped: ['zzgasket'],
    });
    expect(result.relaxation?.unknownTerms).toEqual(['zzgasket']);
    // Every adjusted query still requires all of its words.
    const applied = calls[calls.length - 1].body.query.bool.must[0];
    expect(
      applied.bool.should.find((c: any) => c.multi_match).multi_match
        .minimum_should_match,
    ).toBe('3<75%');
  });

  it('shows nothing, and says why, when the unknown words are most of the query', async () => {
    // Live: no listing mentions bugatti or chiron; "turbo" finds 122.
    const { service, calls } = stubService({
      queries: { turbo: 122 },
      words: { turbo: 122 },
    });
    const result = await service.browseParts({ q: 'bugatti chiron turbo' });

    expect(kinds(calls)).toEqual(['search', 'words', 'candidates']);
    expect(result.total).toBe(0);
    expect(result.relaxed).toBe(false);
    expect(result.items).toEqual([]);
    expect(result.relaxation).toEqual({
      unknownTerms: ['bugatti', 'chiron'],
      alternatives: [
        { query: 'turbo', dropped: ['bugatti', 'chiron'], total: 122 },
      ],
    });
  });

  it('does not count a number as understanding the query', async () => {
    // The old retry returned 490 "related" parts for this.
    const { service } = stubService({
      words: { '15': 207, case: 280 },
      queries: { '15': 207, case: 280 },
    });
    const result = await service.browseParts({ q: 'iphone 15 case' });

    expect(result.total).toBe(0);
    expect(result.relaxed).toBe(false);
    expect(result.relaxation?.applied).toBeUndefined();
    expect(result.relaxation?.unknownTerms).toEqual(['iphone']);
  });

  it('offers the closest shorter searches when every word is known but never together', async () => {
    const { service, calls } = stubService({
      words: { camry: 364, '2019': 4019, radiator: 1333 },
      queries: { 'camry radiator': 10, '2019 radiator': 55, 'camry 2019': 14 },
    });
    const result = await service.browseParts({ q: 'camry 2019 radiator' });

    expect(kinds(calls)).toEqual(['search', 'words', 'candidates']);
    expect(result.total).toBe(0);
    expect(result.relaxed).toBe(false);
    expect(result.relaxation).toEqual({
      unknownTerms: [],
      alternatives: [
        { query: 'camry radiator', dropped: ['2019'], total: 10 },
        { query: '2019 radiator', dropped: ['camry'], total: 55 },
        { query: 'camry 2019', dropped: ['radiator'], total: 14 },
      ],
    });
  });

  it('looks two words shorter when nothing one word shorter matches', async () => {
    const { service, calls } = stubService({
      words: { second: 9, hand: 280, engine: 9136, bmw: 9659 },
      queries: { 'engine bmw': 300, engine: 9136, bmw: 9659, hand: 280 },
    });
    const result = await service.browseParts({ q: 'second hand engine bmw' });

    expect(kinds(calls)).toEqual([
      'search',
      'words',
      'candidates',
      'candidates',
    ]);
    expect(result.total).toBe(0);
    expect(result.relaxation?.alternatives).toEqual([
      { query: 'engine bmw', dropped: ['second', 'hand'], total: 300 },
      { query: 'bmw', dropped: ['second', 'hand', 'engine'], total: 9659 },
      { query: 'engine', dropped: ['second', 'hand', 'bmw'], total: 9136 },
    ]);
  });

  it('reports a clean zero for words nothing mentions', async () => {
    const { service, calls } = stubService({});
    const result = await service.browseParts({ q: 'asdfghjkl' });

    // Nothing to count, so no second analysis request.
    expect(kinds(calls)).toEqual(['search', 'words']);
    expect(result.total).toBe(0);
    expect(result.relaxed).toBe(false);
    expect(result.relaxation).toEqual({
      unknownTerms: ['asdfghjkl'],
      alternatives: [],
    });
  });

  it('counts the typed query without the vehicle and without filters', async () => {
    const { service, calls } = stubService({
      words: { brake: 6789, pad: 2368 },
      queries: { brake: 40, pad: 12 },
      withoutVehicle: 31,
      withoutFilters: 2022,
    });
    const result = await service.browseParts({
      q: 'brake pad',
      vehicleConfigId: 'cfg-1',
      brand: 'FEBEST',
      condition: 'NEW',
    });

    expect(result.total).toBe(0);
    expect(result.relaxation?.withoutVehicle).toBe(31);
    expect(result.relaxation?.withoutFilters).toBe(2022);

    const aggs = calls[2].body.aggs.all.aggs;
    const vehicle = { term: { fitments: 'cfg-1' } };
    // Candidates are counted under the buyer's filters, vehicle included.
    expect(aggs.scoped.filter.bool.filter).toContainEqual(vehicle);
    // "Without vehicle" keeps the other filters and drops only the vehicle.
    expect(aggs.withoutVehicle.filter.bool.filter).not.toContainEqual(vehicle);
    expect(JSON.stringify(aggs.withoutVehicle.filter.bool.filter)).toContain(
      'brand.keyword',
    );
    expect(textOf(aggs.withoutVehicle.filter.bool.must[0])).toBe('brake pad');
    // "Without filters" drops the brand and condition and keeps the vehicle.
    expect(aggs.withoutFilters.filter.bool.filter).toContainEqual(vehicle);
    const unfiltered = JSON.stringify(aggs.withoutFilters.filter.bool.filter);
    expect(unfiltered).not.toContain('brand.keyword');
    expect(unfiltered).not.toContain('offers.condition');
  });

  it('asks for no scope counts when there is no vehicle or filter', async () => {
    const { service, calls } = stubService({
      words: { car: 71, battery: 287 },
      queries: { car: 71, battery: 287 },
    });
    const result = await service.browseParts({ q: 'car battery' });

    const aggs = calls[2].body.aggs.all.aggs;
    expect(aggs.withoutVehicle).toBeUndefined();
    expect(aggs.withoutFilters).toBeUndefined();
    expect(result.relaxation?.withoutVehicle).toBeUndefined();
    expect(result.relaxation?.alternatives.map((a) => a.query)).toEqual([
      'battery',
      'car',
    ]);
  });

  it('checks which words exist across the whole catalogue, not inside the filters', async () => {
    const { service, calls } = stubService({ words: { toyota: 1549 } });
    await service.browseParts({ q: 'hedlight toyota', brand: 'FEBEST' });

    const visible = calls[1].body.aggs.all.aggs.visible.filter.bool.filter;
    expect(JSON.stringify(visible)).not.toContain('brand.keyword');
    expect(calls[1].body.suggest.spelling.term).toMatchObject({
      field: 'title',
      suggest_mode: 'popular',
    });
  });

  it('applies the same adjustment on a deep page and beyond the result window', async () => {
    const catalogue = {
      queries: { 'headlight toyota': 13 },
      words: { toyota: 1549 },
      spelling: { hedlight: [['headlight', 1078, 0.88]] as Array<[string, number, number]> },
    };
    const deep = stubService(catalogue);
    const page2 = await deep.service.browseParts({
      q: 'hedlight toyota',
      page: 2,
    });
    expect(page2.total).toBe(13);
    expect(page2.relaxed).toBe(true);

    const beyond = stubService(catalogue);
    const far = await beyond.service.browseParts({
      q: 'hedlight toyota',
      page: 5000,
      limit: 24,
    });
    expect(far.total).toBe(13);
    expect(far.relaxed).toBe(true);
    expect(far.pageOutOfRange).toBe(true);
    expect(far.relaxation?.applied?.query).toBe('headlight toyota');
  });

  it('never analyses a query that is only a part number', async () => {
    const { service, calls } = stubService({});
    const result = await service.browseParts({ q: 'ZZ99-000-XX1' });

    // No word analysis and no spelling request for a part number. (The second
    // request is the lookup of numbers that start with it.)
    expect(kinds(calls)).not.toContain('words');
    expect(kinds(calls)).not.toContain('candidates');
    expect(result.relaxation).toBeUndefined();
    expect(result.total).toBe(0);
  });

  it('does not analyse a query that has results', async () => {
    const { service, calls } = stubService({ queries: { 'brake pad': 2022 } });
    const result = await service.browseParts({ q: 'brake pad' });

    expect(kinds(calls)).toEqual(['search']);
    expect(result.relaxed).toBe(false);
    expect(result.relaxation).toBeUndefined();
  });

  it('returns a plain zero when the analysis itself fails', async () => {
    const { service } = stubService({ failAt: 1 });
    const result = await service.browseParts({ q: 'hedlight toyota' });

    expect(result.total).toBe(0);
    expect(result.relaxed).toBe(false);
    expect(result.relaxation).toBeUndefined();
    expect(result.searchFailed).toBeUndefined();
  });

  it('flags a failed search instead of reporting an empty result', async () => {
    const { service } = stubService({ failAt: 0 });
    const result = await service.browseParts({ q: 'brake pad' });

    expect(result.total).toBe(0);
    expect(result.searchFailed).toBe(true);

    const beyond = stubService({ failAt: 0 });
    const far = await beyond.service.browseParts({
      q: 'brake pad',
      page: 5000,
      limit: 24,
    });
    expect(far.searchFailed).toBe(true);
  });
});
