/**
 * A part-number search that matches nothing offers the listed numbers that
 * start with what was typed. Counts are the live ones from 2026-12-10.
 */
import { OpenSearchService } from './opensearch.service';
import {
  partialNumberForms,
  startsWithPattern,
} from './browse-identifiers.util';

interface Stub {
  /** Total for the typed query. */
  typedTotal?: number;
  /** Stored values the prefix lookup finds, per field: [value, doc count]. */
  oe?: Array<[string, number]>;
  mpn?: Array<[string, number]>;
  /** Parts a search for a suggested number returns. Missing = 0. */
  totals?: Record<string, number>;
  failLookup?: boolean;
}

function stubService(stub: Stub) {
  const bodies: any[] = [];
  const service = new OpenSearchService();
  jest.spyOn((service as any).logger, 'warn').mockImplementation(() => {});
  (service as any).client = {
    search: async ({ body }: any) => {
      bodies.push(body);
      if (body.aggs?.oe) {
        if (stub.failLookup) throw new Error('index unavailable');
        const buckets = (list?: Array<[string, number]>) =>
          (list ?? []).map(([key, doc_count]) => ({ key, doc_count }));
        return {
          body: {
            hits: { hits: [] },
            aggregations: {
              oe: { buckets: buckets(stub.oe) },
              mpn: { buckets: buckets(stub.mpn) },
            },
          },
        };
      }
      if (body.aggs?.numbers) {
        const filters = body.aggs.numbers.filters.filters;
        const buckets: Record<string, any> = {};
        for (const [key, clause] of Object.entries<any>(filters)) {
          const text = clause.bool.should.find((c: any) => c.multi_match)
            .multi_match.query;
          buckets[key] = { doc_count: stub.totals?.[text] ?? 0 };
        }
        return {
          body: { hits: { hits: [] }, aggregations: { numbers: { buckets } } },
        };
      }
      return {
        body: {
          hits: {
            total: { value: stub.typedTotal ?? 0, relation: 'eq' },
            hits: [],
          },
          aggregations: {},
        },
      };
    },
  };
  return { service, bodies };
}

describe('startsWithPattern', () => {
  it('matches stored numbers that start with the typed one, any separators or case', () => {
    const pattern = startsWithPattern('52119604')!;
    const re = new RegExp(`^${pattern}$`);
    expect(re.test('5211960481')).toBe(true);
    expect(re.test('52119-60481')).toBe(true);
    expect(re.test('52119 60481')).toBe(true);
    expect(re.test('152119604')).toBe(false); // must start with it
    expect(re.test('5211960')).toBe(false); // shorter than what was typed

    const letters = new RegExp(`^${startsWithPattern('hk833c')!}$`);
    expect(letters.test('HK83-3C662-BB')).toBe(true);
    expect(letters.test('hk833c662bb')).toBe(true);
  });

  it('refuses a fragment too short to narrow anything', () => {
    expect(startsWithPattern('5211')).toBeNull();
    expect(startsWithPattern('36727')).toBeNull();
    expect(startsWithPattern('')).toBeNull();
    expect(startsWithPattern('1'.repeat(30))).toBeNull();
  });
});

describe('partialNumberForms', () => {
  it('also tries the A-prefixed form of an all-digit number', () => {
    expect(partialNumberForms(['2128200'])).toEqual(['2128200', 'A2128200']);
    expect(partialNumberForms(['A21282001'])).toEqual(['A21282001']);
    expect(partialNumberForms(['hk83-3c66'])).toEqual(['HK833C66']);
    expect(partialNumberForms([])).toEqual([]);
  });
});

describe('browseParts number suggestions', () => {
  it('offers the full numbers behind a partial one, with real counts', async () => {
    const { service, bodies } = stubService({
      oe: [
        ['5211960481', 1],
        ['521196048', 1],
      ],
      mpn: [['521196048', 1]],
      totals: { '5211960481': 1, '521196048': 1 },
    });
    const result = await service.browseParts({ q: '52119604' });

    expect(result.total).toBe(0);
    expect(result.identifierQuery).toBe(true);
    expect(result.numberSuggestions).toEqual([
      { number: '521196048', total: 1 },
      { number: '5211960481', total: 1 },
    ]);
    // Nothing is shown in place of the typed number.
    expect(result.items).toEqual([]);
    expect(result.relaxed).toBe(false);

    // The lookup is a prefix match on both number fields.
    const lookup = bodies[1];
    const pattern = startsWithPattern('52119604');
    expect(lookup.query.bool.should).toContainEqual({
      regexp: { oeNumbers: { value: pattern } },
    });
    expect(lookup.query.bool.should).toContainEqual({
      regexp: { 'manufacturerPartNumber.keyword': { value: pattern } },
    });
    expect(lookup.aggs.oe.terms.include).toContain(pattern);
  });

  it('keeps one spelling of a number stored with and without dashes', async () => {
    const { service } = stubService({
      oe: [
        ['HK83-3C662-BB', 1],
        ['HK833C662BB', 2],
      ],
      totals: { HK833C662BB: 2, 'HK83-3C662-BB': 2 },
    });
    const result = await service.browseParts({ q: 'HK83-3C66' });
    expect(result.numberSuggestions).toEqual([
      { number: 'HK833C662BB', total: 2 },
    ]);
  });

  it('skips values that hold several numbers, and numbers a search would not find', async () => {
    const { service } = stubService({
      oe: [
        ['212-820-00-08, 2128200008', 2],
        ['A2128200139', 3],
        ['2128200999', 1],
      ],
      totals: { A2128200139: 3 }, // 2128200999 is hidden by the buyer's filters
    });
    const result = await service.browseParts({ q: '2128200' });
    expect(result.numberSuggestions).toEqual([
      { number: 'A2128200139', total: 3 },
    ]);
  });

  it('offers at most five, the ones with the most parts first', async () => {
    const oe: Array<[string, number]> = [];
    const totals: Record<string, number> = {};
    for (let i = 1; i <= 9; i++) {
      oe.push([`1234567${i}`, i]);
      totals[`1234567${i}`] = i;
    }
    const { service } = stubService({ oe, totals });
    const result = await service.browseParts({ q: '1234567' });
    expect(result.numberSuggestions?.map((s) => s.total)).toEqual([
      9, 8, 7, 6, 5,
    ]);
  });

  it('looks inside the buyer filters', async () => {
    const { service, bodies } = stubService({});
    await service.browseParts({ q: 'A21282001', condition: 'NEW' });
    expect(JSON.stringify(bodies[1].query.bool.filter)).toContain(
      'offers.condition',
    );
  });

  it('adds nothing when the number is found, or is not a part-number search', async () => {
    const found = stubService({ typedTotal: 1 });
    const hit = await found.service.browseParts({ q: '5211960481' });
    expect(found.bodies).toHaveLength(1);
    expect(hit.numberSuggestions).toBeUndefined();

    const words = stubService({ typedTotal: 5 });
    const descriptive = await words.service.browseParts({ q: 'brake pad' });
    expect(descriptive.numberSuggestions).toBeUndefined();
  });

  it('returns a plain zero when nothing starts with it or the lookup fails', async () => {
    const none = stubService({});
    expect(
      (await none.service.browseParts({ q: 'ZZ99-000-XX1' })).numberSuggestions,
    ).toBeUndefined();

    const broken = stubService({ failLookup: true });
    const result = await broken.service.browseParts({ q: '52119604' });
    expect(result.total).toBe(0);
    expect(result.numberSuggestions).toBeUndefined();
    expect(result.searchFailed).toBeUndefined();
  });
});
