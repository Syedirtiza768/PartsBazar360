/**
 * Captures the OpenSearch body `browseParts` actually emits.
 *
 * The regression these lock down: the descriptive `multi_match` had no
 * `minimum_should_match`, and multi_match defaults to `operator: or`. Live,
 * that made "Audi bumper" return the union of both terms (10,932 hits against
 * an intersection of ~208), made "Audi Q7 bumper" return MORE results than
 * "Audi bumper" (11,063), and made "zzzz bumper" identical to "bumper" (1,934)
 * because an unmatchable token was simply ignored.
 */
import { OpenSearchService } from './opensearch.service';
import { offerPriceRangeQuery } from './offer-price.util';

type Captured = { body: any };

/** Stub client that records every search body and returns a fixed hit count. */
function stubService(totalPerCall: number[], aggregations: any = {}) {
  const calls: Captured[] = [];
  let call = 0;
  const service = new OpenSearchService();
  (service as any).client = {
    search: async ({ body }: any) => {
      calls.push({ body });
      const total = totalPerCall[Math.min(call, totalPerCall.length - 1)];
      call++;
      return {
        body: {
          hits: { total: { value: total, relation: 'eq' }, hits: [] },
          aggregations,
        },
      };
    },
  };
  return { service, calls };
}

/** The should-clauses of the keyword part of the emitted query. */
function shouldOf(body: any): any[] {
  return body.query.bool.must[0].bool.should;
}

/** Values probed on a field at a given boost (the exact probe is 60, alternates 40). */
function numbersProbed(body: any, field: string, boost?: number): string[] {
  return shouldOf(body)
    .filter(
      (clause: any) =>
        clause.terms?.[field] &&
        (boost === undefined || clause.terms.boost === boost),
    )
    .flatMap((clause: any) => clause.terms[field]);
}

/** The descriptive multi_match clause inside the emitted query. */
function multiMatchOf(body: any) {
  const should = body.query.bool.must[0].bool.should;
  return should.find((clause: any) => clause.multi_match)?.multi_match;
}

describe('browseParts query construction', () => {
  it('requires every term of a short query', async () => {
    const { service, calls } = stubService([500]);
    await service.browseParts({ q: 'Audi bumper' });

    const mm = multiMatchOf(calls[0].body);
    // "3<75%" = require all terms at 3 or fewer. A bare "75%" rounds down and
    // would still let a two-token query match on one token.
    expect(mm.minimum_should_match).toBe('3<75%');
  });

  it('keeps part-number clauses outside the msm guard', async () => {
    const { service, calls } = stubService([500]);
    await service.browseParts({ q: '8R0807453C' });

    // A pasted part number must still resolve on its own, so the outer bool
    // stays at minimum_should_match: 1.
    expect(numbersProbed(calls[0].body, 'normalizedPartNumbers', 60)).toEqual([
      '8R0807453C',
    ]);
    expect(calls[0].body.query.bool.must[0].bool.minimum_should_match).toBe(1);
  });

  it('normalizes the Bentley OE separator variants to the same exact lookup', async () => {
    const exactTerms: string[] = [];

    for (const q of ['3W0121064F', '3W0-121-064-F']) {
      const { service, calls } = stubService([1]);
      const result = await service.browseParts({ q });
      expect(result.total).toBe(1);
      exactTerms.push(
        ...numbersProbed(calls[0].body, 'normalizedPartNumbers', 60),
      );
    }

    expect(exactTerms).toEqual(['3W0121064F', '3W0121064F']);
  });

  it('also looks up a Mercedes A-prefixed number without the A', async () => {
    const { service, calls } = stubService([1]);
    await service.browseParts({ q: 'A2115410001' });

    expect(numbersProbed(calls[0].body, 'normalizedPartNumbers', 60)).toEqual([
      'A2115410001',
    ]);
    expect(numbersProbed(calls[0].body, 'normalizedPartNumbers', 40)).toEqual([
      '2115410001',
    ]);
  });

  it('adds no alternate clause for a number with no other forms', async () => {
    const { service, calls } = stubService([1]);
    await service.browseParts({ q: '8R0807453C' });

    expect(numbersProbed(calls[0].body, 'normalizedPartNumbers', 40)).toEqual(
      [],
    );
  });

  it('does not retry when strict matching finds enough', async () => {
    const { service, calls } = stubService([500]);
    const result = await service.browseParts({ q: 'Audi bumper' });

    expect(calls).toHaveLength(1);
    expect(result.relaxed).toBe(false);
  });

  it('does not relax a thin but non-empty result set', async () => {
    // A pasted part number legitimately returns one hit. Labelling that
    // "no exact matches — showing related parts" mislabels a perfect match,
    // which is exactly what a threshold-based retry did on 8R0807453C.
    const { service, calls } = stubService([1, 900]);
    const result = await service.browseParts({ q: '8R0807453C' });

    expect(calls).toHaveLength(1);
    expect(result.relaxed).toBe(false);
    expect(result.total).toBe(1);
  });

  it('never retries with looser matching when strict finds nothing', async () => {
    // The old fallback re-ran the query at 2<50%, which for three words is
    // ONE word: "iphone 15 case" came back as 490 "related" parts. What
    // happens instead is covered in opensearch.no-match.spec.ts.
    const { service, calls } = stubService([0, 40]);
    const result = await service.browseParts({
      q: 'front bumper for 2018 Audi Q7',
    });

    expect(multiMatchOf(calls[0].body).minimum_should_match).toBe('3<75%');
    expect(JSON.stringify(calls)).not.toContain('2<50%');
    // The stub's catalogue knows none of the words, so nothing is shown.
    expect(result.relaxed).toBe(false);
    expect(result.total).toBe(0);
    expect(result.items).toEqual([]);
  });

  it('gives page 2 of a no-match query the same answer as page 1', async () => {
    // Regression: an adjustment used to run only on page 1, so page 1 showed
    // thousands of parts and page 2 said "No matching parts".
    const first = stubService([0]);
    const page1 = await first.service.browseParts({ q: 'xyzzy brake pad' });
    const second = stubService([0]);
    const page2 = await second.service.browseParts({
      q: 'xyzzy brake pad',
      page: 2,
    });

    expect(page2.total).toBe(page1.total);
    expect(page2.relaxed).toBe(page1.relaxed);
    expect(page2.relaxation).toEqual(page1.relaxation);
  });

  it('keeps strict matching on deep pages when strict results exist', async () => {
    const { service, calls } = stubService([500]);
    const result = await service.browseParts({ q: 'Audi bumper', page: 3 });

    expect(calls).toHaveLength(1);
    expect(result.relaxed).toBe(false);
  });

  it('appends a unique keyword id tiebreak to every sort order', async () => {
    // Without a unique final tiebreak, ties at a page boundary can swap order
    // across segment merges — duplicating or dropping items between pages.
    // Must match the live canonical_parts mapping, where id is a top-level
    // keyword (verified live 2026-08-24).
    for (const sort of [
      'relevance',
      'newest',
      'price_asc',
      'price_desc',
    ] as const) {
      const { service, calls } = stubService([100]);
      await service.browseParts({ q: 'brake pad', sort });
      const clause = calls[0].body.sort;
      expect(clause[clause.length - 1]).toEqual({
        id: { order: 'asc' },
      });
    }
  });

  it('keeps explicit sorts monotonic instead of prioritizing images', async () => {
    const { service, calls } = stubService([100]);

    await service.browseParts({ q: 'brake pad', sort: 'price_desc' });

    expect(calls[0].body.sort[0]._script).toMatchObject({
      type: 'number',
      order: 'desc',
      mode: 'min',
    });
    expect(calls[0].body.sort[0]).not.toHaveProperty('hasImage');
  });

  it('sorts and filters by the same nested offers for offer-scoped refinements', async () => {
    const { service, calls } = stubService([100]);

    await service.browseParts({
      q: 'brake pad',
      sourceTag: 'YNTD',
      minPrice: 10,
      sort: 'price_asc',
    });

    expect(calls[0].body.sort[0]).toEqual({
      _script: expect.objectContaining({
        order: 'asc',
        mode: 'min',
        nested: expect.objectContaining({ path: 'offers' }),
      }),
    });
    // The sort looks at the same offers the filter kept.
    expect(calls[0].body.sort[0]._script.nested.filter.bool.filter).toEqual(
      expect.arrayContaining([
        { terms: { 'offers.sourceTag': ['YNTD'] } },
        offerPriceRangeQuery(10, undefined, 'AED'),
      ]),
    );
    const offerFilter = calls[0].body.query.bool.filter.find(
      (clause: any) => clause.nested?.path === 'offers',
    );
    expect(offerFilter.nested.query.bool.filter).toEqual(
      expect.arrayContaining([
        { terms: { 'offers.sourceTag': ['YNTD'] } },
        offerPriceRangeQuery(10, undefined, 'AED'),
      ]),
    );
  });

  it('reports the true total — never a fake 0 — beyond the result window', async () => {
    // Regression: pages past max_result_window used to return total 0, making
    // a stale/hand-edited deep URL claim the whole catalog was empty.
    const { service, calls } = stubService([107565]);
    const result = await service.browseParts({ page: 5000, limit: 24 });

    // One cheap size:0 count query, no hits requested.
    expect(calls).toHaveLength(1);
    expect(calls[0].body.size).toBe(0);
    expect(calls[0].body.from).toBeUndefined();
    expect(result.items).toEqual([]);
    expect(result.total).toBe(107565);
    expect(result.pageOutOfRange).toBe(true);
  });

  it('reports a true zero beyond the result window for no-match queries', async () => {
    const { service } = stubService([0, 40]);
    const result = await service.browseParts({
      q: 'xyzzy brake pad',
      page: 5000,
      limit: 24,
    });

    expect(result.total).toBe(0);
    expect(result.relaxed).toBeUndefined();
    expect(result.relaxation).toBeDefined();
    expect(result.pageOutOfRange).toBe(true);
  });

  it('emits no query clause for a filter-only browse', async () => {
    const { service, calls } = stubService([500]);
    await service.browseParts({ category: 'Body' });

    expect(calls[0].body.query.bool.must[0]).toEqual({ match_all: {} });
    expect(calls).toHaveLength(1);
  });

  it('omits facet aggregations for count-only previews', async () => {
    const { service, calls } = stubService([36790]);
    const result = await service.browseParts({
      partType: 'AFTERMARKET',
      limit: 1,
      includeFacets: false,
    });

    expect(calls[0].body.aggs).toBeUndefined();
    expect(result.total).toBe(36790);
    expect(result.facets).toEqual({
      brands: [],
      categories: [],
      categoryGroups: [],
      makes: [],
      partTypes: [],
      conditions: [],
      sourceTags: [],
    });
  });

  it('clubs spelling and case variants into canonical facet buckets', async () => {
    const { service } = stubService([100], {
      brands: {
        names: {
          buckets: [
            { key: 'Mercedes', doc_count: 10 },
            { key: 'MERCEDES BENZ', doc_count: 20 },
            { key: 'Mercedes-Benz', doc_count: 30 },
            { key: 'MEYLE-1006100011', doc_count: 1 },
            { key: 'MEYLE', doc_count: 1291 },
            { key: 'REMSA-1379.00', doc_count: 1 },
            { key: 'REMSA', doc_count: 48 },
          ],
        },
      },
      makes: {
        names: {
          buckets: [
            { key: 'Toyota', doc_count: 40 },
            { key: 'TOYOTA', doc_count: 5 },
            { key: 'PEUGEOT/CITROEN', doc_count: 12 },
          ],
        },
      },
    });

    const result = await service.browseParts({});

    expect(result.facets.brands).toContainEqual({
      name: 'Mercedes-Benz',
      count: 60,
    });
    expect(result.facets.makes).toContainEqual({ name: 'Toyota', count: 45 });
    expect(result.facets.brands).toContainEqual({ name: 'MEYLE', count: 1292 });
    expect(result.facets.brands).toContainEqual({ name: 'REMSA', count: 49 });
    expect(result.facets.makes).toContainEqual({ name: 'Peugeot', count: 12 });
    expect(result.facets.makes).toContainEqual({ name: 'Citroen', count: 12 });
  });

  it('expands canonical selections to legacy indexed aliases', async () => {
    const { service, calls } = stubService([100]);
    await service.browseParts({
      brand: 'Volkswagen',
      make: 'Mercedes-Benz',
    });

    const filters = calls[0].body.query.bool.filter;
    const brandTerms = filters.find(
      (value: any) => value.terms?.['brand.keyword'],
    ).terms['brand.keyword'];
    const makeTerms = filters.find(
      (value: any) => value.terms?.['makes.keyword'],
    ).terms['makes.keyword'];

    expect(brandTerms).toEqual(
      expect.arrayContaining(['Volkswagen', 'VW', 'volkwagen']),
    );
    expect(makeTerms).toEqual(
      expect.arrayContaining(['Mercedes-Benz', 'Mercedes', 'mercedes benz']),
    );
  });
});

/**
 * Live failures on 2026-12-10 that these lock down
 * (docs/audits/SEARCH_NAV_AUDIT_AND_PLAN_2026-12-10.md, F1, F4, F10).
 */
describe('browseParts identifiers, vehicle and condition', () => {
  it.each([['52119-60481'], ['52119 60481'], ['OEM 5211960481']])(
    'probes 5211960481 on the fields every document has for %p',
    async (q) => {
      const { service, calls } = stubService([1]);
      await service.browseParts({ q });

      const body = calls[0].body;
      expect(numbersProbed(body, 'normalizedPartNumbers', 60)).toEqual([
        '5211960481',
      ]);
      // Most live documents have no normalizedPartNumbers, so the stored
      // identifier fields must be probed too.
      expect(numbersProbed(body, 'oeNumbers')).toContain('5211960481');
      expect(numbersProbed(body, 'manufacturerPartNumber.keyword')).toContain(
        '5211960481',
      );
    },
  );

  it('matches a stored number whatever separators the seller used', async () => {
    const { service, calls } = stubService([1]);
    await service.browseParts({ q: '521190K510' });

    const regexps = shouldOf(calls[0].body).filter((c: any) => c.regexp);
    const fields = regexps.map((c: any) => Object.keys(c.regexp)[0]);
    expect(fields).toEqual(
      expect.arrayContaining(['oeNumbers', 'manufacturerPartNumber.keyword']),
    );
    const { value, case_insensitive } = regexps[0].regexp[fields[0]];
    expect(case_insensitive).toBe(true);
    expect(new RegExp(`^${value}$`, 'i').test('52119-0K510')).toBe(true);
  });

  it('finds the number inside a longer query', async () => {
    const { service, calls } = stubService([1]);
    const result = await service.browseParts({ q: 'toyota 5211960481 bumper' });

    expect(numbersProbed(calls[0].body, 'oeNumbers')).toContain('5211960481');
    // Still a descriptive query: the usual term rule applies to its words.
    expect(multiMatchOf(calls[0].body).minimum_should_match).toBe('3<75%');
    expect(result.partNumbers).toEqual(['5211960481']);
    expect(result.identifierQuery).toBe(false);
  });

  it('requires all text of an identifier-only query and never relaxes it', async () => {
    const { service, calls } = stubService([0]);
    const result = await service.browseParts({ q: 'ZZ99-000-XX1' });

    expect(multiMatchOf(calls[0].body).minimum_should_match).toBe('100%');
    // No looser retry, so an unknown number reports zero. The second request
    // looks for listed numbers that start with it (none in this stub).
    expect(calls).toHaveLength(2);
    expect(JSON.stringify(calls[1].body)).toContain('regexp');
    expect(result.numberSuggestions).toBeUndefined();
    expect(result.total).toBe(0);
    expect(result.relaxed).toBe(false);
    expect(result.identifierQuery).toBe(true);
  });

  it('analyses a descriptive query that matches nothing', async () => {
    const { service, calls } = stubService([0, 12]);
    const result = await service.browseParts({
      q: 'front bumper for 2018 audi q7',
    });

    // Unlike an identifier, a descriptive query gets the no-match analysis.
    expect(calls.length).toBeGreaterThan(1);
    expect(result.relaxation).toBeDefined();
    expect(result.identifierQuery).toBeUndefined();
  });

  it('filters by vehicle on the real fitments field, in results and in every facet', async () => {
    const { service, calls } = stubService([40]);
    await service.browseParts({
      vehicleConfigId: 'cfg-1',
      category: 'Brakes',
      sort: 'price_desc',
    });

    const body = calls[0].body;
    const vehicleTerm = { term: { fitments: 'cfg-1' } };
    expect(body.query.bool.filter).toContainEqual(vehicleTerm);
    // The other filters and the sort still apply in vehicle mode.
    expect(body.query.bool.filter).toContainEqual({
      terms: { 'category.keyword': ['Brakes'] },
    });
    expect(body.sort[0]._script).toMatchObject({ order: 'desc', mode: 'min' });
    for (const facet of ['categories', 'brands', 'makes', 'conditions']) {
      expect(body.aggs.all.aggs[facet].filter.bool.filter).toContainEqual(
        vehicleTerm,
      );
    }
    expect(JSON.stringify(body)).not.toContain('fitments.keyword');
  });

  it('filters condition on the nested offer, alongside price', async () => {
    const { service, calls } = stubService([10]);
    await service.browseParts({
      q: 'alternator',
      condition: 'NEW',
      maxPrice: 500,
      sort: 'price_asc',
    });

    const body = calls[0].body;
    const nested = body.query.bool.filter.find((f: any) => f.nested);
    expect(nested.nested.path).toBe('offers');
    expect(nested.nested.query.bool.filter).toEqual(
      expect.arrayContaining([
        { terms: { 'offers.condition': ['NEW'] } },
        offerPriceRangeQuery(undefined, 500, 'AED'),
      ]),
    );
    // The empty part-level roll-up is no longer used anywhere.
    expect(JSON.stringify(body)).not.toContain('conditions.keyword');
    // Price sort follows the cheapest NEW offer, not the part's overall minimum.
    expect(body.sort[0]._script.nested.filter.bool.filter).toContainEqual(
      { terms: { 'offers.condition': ['NEW'] } },
    );
  });

  it('does not apply the condition filter to its own facet', async () => {
    const { service, calls } = stubService([10]);
    await service.browseParts({ q: 'alternator', condition: 'NEW' });

    const facet = calls[0].body.aggs.all.aggs.conditions;
    expect(JSON.stringify(facet.filter)).not.toContain('offers.condition');
    expect(facet.aggs.offers.nested.path).toBe('offers');
    expect(facet.aggs.offers.aggs.matching.aggs.names.terms.field).toBe(
      'offers.condition',
    );
  });

  it('reports condition counts as parts, not offers', async () => {
    const { service } = stubService([365], {
      conditions: {
        offers: {
          matching: {
            names: {
              buckets: [
                { key: 'NEW', doc_count: 140, parts: { doc_count: 110 } },
                { key: 'USED', doc_count: 260, parts: { doc_count: 255 } },
              ],
            },
          },
        },
      },
    });

    const result = await service.browseParts({ q: 'alternator' });

    expect(result.facets.conditions).toEqual([
      { name: 'NEW', count: 110 },
      { name: 'USED', count: 255 },
    ]);
  });
});

describe('browseParts facet scope', () => {
  it('computes facets outside the filtered result set so a facet can exclude itself', async () => {
    const { service, calls } = stubService([28]);
    await service.browseParts({ q: 'alternator', make: 'BMW' });

    const body = calls[0].body;
    expect(body.aggs.all.global).toEqual({});
    // The results are filtered to BMW ...
    expect(body.query.bool.filter).toContainEqual({
      terms: { 'makes.keyword': expect.arrayContaining(['BMW']) },
    });
    // ... the makes facet is not, so the other makes stay selectable ...
    expect(JSON.stringify(body.aggs.all.aggs.makes.filter)).not.toContain(
      'makes.keyword',
    );
    // ... while every other facet still respects the BMW filter.
    expect(JSON.stringify(body.aggs.all.aggs.brands.filter)).toContain(
      'makes.keyword',
    );
  });

  it('reads facets from the global wrapper', async () => {
    const { service } = stubService([10], {
      all: {
        doc_count: 100,
        brands: { names: { buckets: [{ key: 'BOSCH', doc_count: 7 }] } },
      },
    });

    const result = await service.browseParts({ q: 'alternator' });

    expect(result.facets.brands).toContainEqual({ name: 'BOSCH', count: 7 });
  });
});

describe('browseParts price sort across currencies', () => {
  const sortOf = async (opts: Parameters<OpenSearchService['browseParts']>[0]) => {
    const { service, calls } = stubService([100]);
    await service.browseParts(opts);
    return calls[0].body.sort;
  };

  it('compares offers in one currency instead of by the bare number', async () => {
    // Live on 2026-12-10: about 78,000 offers in USD and 29,000 in AED. Sorting
    // the raw numbers put a USD 150 part (AED 551) between AED 149 and AED 151.
    const sort = await sortOf({ q: 'alternator', sort: 'price_asc' });
    const script = sort[0]._script;

    expect(script.type).toBe('number');
    expect(script.script.lang).toBe('painless');
    expect(script.script.source).toContain("doc['offers.price'].value * rate");
    expect(script.script.source).toContain("doc['offers.currency']");
    expect(script.script.params.rates).toMatchObject({
      AED: 1,
      USD: 3.6725,
      EUR: 3.98,
      GBP: 4.65,
      SAR: 0.979,
    });
    // Never the currency-less roll-up field.
    expect(JSON.stringify(sort)).not.toContain('minPrice');
  });

  it('reads an offer with no currency as AED and leaves an unknown one unconverted', async () => {
    const sort = await sortOf({ sort: 'price_asc' });
    const source: string = sort[0]._script.script.source;
    expect(source).toContain("doc['offers.currency'].size() == 0 ? 'AED'");
    expect(source).toContain('params.rates.containsKey(currency) ? params.rates[currency] : 1.0');
    expect(source).toContain('.toUpperCase()');
  });

  it('prices a part by its cheapest offer in both directions', async () => {
    const asc = await sortOf({ sort: 'price_asc' });
    const desc = await sortOf({ sort: 'price_desc' });
    expect(asc[0]._script).toMatchObject({ order: 'asc', mode: 'min' });
    expect(desc[0]._script).toMatchObject({ order: 'desc', mode: 'min' });
  });

  it('puts an offer with no price last whichever way the list runs', async () => {
    const asc = await sortOf({ sort: 'price_asc' });
    const desc = await sortOf({ sort: 'price_desc' });
    expect(asc[0]._script.script.params.missing).toBeGreaterThan(1e12);
    expect(desc[0]._script.script.params.missing).toBeLessThan(0);
    expect(asc[0]._script.script.source).toContain(
      "if (doc['offers.price'].size() == 0) { return params.missing; }",
    );
  });

  it('always looks only at buyer-visible offers, with or without an offer filter', async () => {
    const plain = await sortOf({ sort: 'price_asc' });
    expect(plain[0]._script.nested).toEqual({
      path: 'offers',
      filter: { bool: { filter: [{ exists: { field: 'offers.sellerId' } }] } },
    });
    const used = await sortOf({ sort: 'price_asc', condition: 'USED' });
    expect(used[0]._script.nested.filter.bool.filter).toContainEqual({
      terms: { 'offers.condition': ['USED'] },
    });
  });

  it('keeps the date and id tiebreaks, and leaves the other sorts alone', async () => {
    const price = await sortOf({ sort: 'price_asc' });
    expect(price.slice(1)).toEqual([
      { createdAt: { order: 'desc' } },
      { id: { order: 'asc' } },
    ]);
    const newest = await sortOf({ sort: 'newest' });
    expect(JSON.stringify(newest)).not.toContain('_script');
    const relevance = await sortOf({ q: 'alternator' });
    expect(relevance[0]).toEqual({ _score: { order: 'desc' } });
    expect(JSON.stringify(relevance)).not.toContain('_script');
  });
});

describe('browseParts price filter across currencies', () => {
  const bodyOf = async (opts: Parameters<OpenSearchService['browseParts']>[0]) => {
    const { service, calls } = stubService([100]);
    await service.browseParts(opts);
    return calls[0].body;
  };
  const offerFilterOf = (body: any): any[] =>
    body.query.bool.filter.find((f: any) => f.nested?.path === 'offers').nested
      .query.bool.filter;

  it('converts the range for each offer currency instead of comparing bare numbers', async () => {
    // Live on 2026-12-10: "alternator, 100 to 500" returned parts priced up
    // to AED 1,689, because a USD 460 offer has the number 460.
    const body = await bodyOf({ q: 'alternator', minPrice: 100, maxPrice: 500 });
    const range = offerFilterOf(body).find((f: any) => f.bool?.should);

    expect(range).toEqual(offerPriceRangeQuery(100, 500, 'AED'));
    const usd = range.bool.should.find((c: any) =>
      c.bool.filter?.[0]?.terms?.['offers.currency']?.includes('USD'),
    );
    // AED 100 to 500 is USD 27.23 to 136.15.
    expect(usd.bool.filter[1]).toEqual({
      range: { 'offers.price': { gte: 27.2294, lte: 136.147 } },
    });
  });

  it('reads the range in the currency the buyer typed it in', async () => {
    const body = await bodyOf({ minPrice: 100, maxPrice: 500, priceCurrency: 'usd' });
    const range = offerFilterOf(body).find((f: any) => f.bool?.should);
    expect(range).toEqual(offerPriceRangeQuery(100, 500, 'USD'));
    const aed = range.bool.should.find((c: any) =>
      c.bool.filter?.[0]?.terms?.['offers.currency']?.includes('AED'),
    );
    // USD 100 to 500 is AED 367.25 to 1,836.25.
    expect(aed.bool.filter[1]).toEqual({
      range: { 'offers.price': { gte: 367.25, lte: 1836.25 } },
    });
  });

  it('falls back to AED for a currency it does not know', async () => {
    const body = await bodyOf({ maxPrice: 200, priceCurrency: 'XYZ' });
    expect(offerFilterOf(body)).toContainEqual(
      offerPriceRangeQuery(undefined, 200, 'AED'),
    );
  });

  it('applies the same converted range to the sort and to every other facet', async () => {
    const body = await bodyOf({ q: 'alternator', maxPrice: 500, sort: 'price_asc' });
    const range = offerPriceRangeQuery(undefined, 500, 'AED');

    expect(body.sort[0]._script.nested.filter.bool.filter).toContainEqual(range);
    for (const facet of ['brands', 'categories', 'makes', 'partTypes']) {
      const nested = body.aggs.all.aggs[facet].filter.bool.filter.find(
        (f: any) => f.nested?.path === 'offers',
      );
      expect(nested.nested.query.bool.filter).toContainEqual(range);
    }
    // The condition facet counts offers, so it carries the range on the offer.
    expect(
      body.aggs.all.aggs.conditions.aggs.offers.aggs.matching.filter.bool.filter,
    ).toContainEqual(range);
  });

  it('adds no price clause when no range is set', async () => {
    const body = await bodyOf({ q: 'alternator', priceCurrency: 'USD' });
    expect(offerFilterOf(body)).toEqual([
      { exists: { field: 'offers.sellerId' } },
    ]);
  });
});

describe('browseParts with a vehicle scope', () => {
  const scope = {
    filter: { terms: { fitments: ['cfg-a', 'cfg-b'], _name: 'vehicle_fitment' } },
    boosts: [{ match: { title: { query: '2019', boost: 6 } } }],
  };

  function capture() {
    const calls: any[] = [];
    const service = new OpenSearchService();
    (service as any).client = {
      search: async (args: any) => {
        calls.push(args);
        return {
          body: {
            hits: { total: { value: 0, relation: 'eq' }, hits: [] },
            aggregations: {},
          },
        };
      },
    };
    return { service, calls };
  }

  it('filters results and every facet count by the scope, and only orders by its preferences', async () => {
    const { service, calls } = capture();
    await service.browseParts({
      q: 'radiator',
      vehicleScope: scope,
      relaxOnNoMatch: false,
    });
    const body = calls[0].body;
    expect(body.query.bool.filter).toContainEqual(scope.filter);
    // The preference is a score clause beside the query, never a filter.
    expect(body.query.bool.should).toContainEqual(scope.boosts[0]);
    expect(JSON.stringify(body.query.bool.filter)).not.toContain('"2019"');
    const aggs = body.aggs.all.aggs;
    for (const name of ['brands', 'makes', 'conditions', 'categories']) {
      expect(JSON.stringify(aggs[name])).toContain('cfg-a');
    }
  });

  it('filters results and every facet count by a brand scope, the brand facet included', async () => {
    const { service, calls } = capture();
    const brandScope = {
      filter: { match_phrase: { brand: { query: 'brembo', _name: 'brand_field' } } },
      boosts: [{ constant_score: { filter: { match: { title: 'oem' } }, boost: 50 } }],
    };
    await service.browseParts({
      q: 'brake pads',
      vehicleScope: scope,
      brandScope,
      relaxOnNoMatch: false,
    });
    const body = calls[0].body;
    expect(body.query.bool.filter).toContainEqual(scope.filter);
    expect(body.query.bool.filter).toContainEqual(brandScope.filter);
    expect(body.query.bool.should).toContainEqual(brandScope.boosts[0]);
    const aggs = body.aggs.all.aggs;
    for (const name of ['brands', 'makes', 'conditions', 'categories']) {
      expect(JSON.stringify(aggs[name])).toContain('brand_field');
    }
  });

  it('keeps Best match order for a search read entirely into a scope', async () => {
    const { service, calls } = capture();
    await service.browseParts({
      brandScope: { filter: { match_phrase: { brand: 'brembo' } } },
      relaxOnNoMatch: false,
    });
    // Preferences and the photo nudge, then newest.
    expect(calls[0].body.sort[0]).toEqual({ _score: { order: 'desc' } });
    // A browse with no search and no scope is newest first, as before.
    await service.browseParts({ relaxOnNoMatch: false });
    expect(calls[1].body.sort[0]).toEqual({ createdAt: { order: 'desc' } });
    // A chosen order is never overridden.
    await service.browseParts({
      brandScope: { filter: { match_phrase: { brand: 'brembo' } } },
      sort: 'newest',
      relaxOnNoMatch: false,
    });
    expect(calls[2].body.sort[0]).toEqual({ createdAt: { order: 'desc' } });
  });

  it('lists everything in a brand scope when no part is typed', async () => {
    const { service, calls } = capture();
    const brandScope = {
      filter: { match_phrase: { brand: { query: 'brembo' } } },
    };
    await service.browseParts({ brandScope, relaxOnNoMatch: false });
    const body = calls[0].body;
    expect(body.query.bool.must).toEqual([{ match_all: {} }]);
    expect(body.query.bool.filter).toContainEqual(brandScope.filter);
  });

  it('reports zero without trying a looser search when told not to relax', async () => {
    const { service, calls } = capture();
    const result = await service.browseParts({
      q: 'door handle',
      vehicleScope: scope,
      relaxOnNoMatch: false,
    });
    expect(calls).toHaveLength(1);
    expect(result.total).toBe(0);
    expect(result.relaxation).toBeUndefined();
  });
});

describe('browseParts recommended order', () => {
  const sortOf = async (opts: Parameters<OpenSearchService['browseParts']>[0]) => {
    const { service, calls } = stubService([100]);
    await service.browseParts(opts);
    return calls[0].body.sort as any[];
  };
  const leadsWithNew = (sort: any[]) =>
    String(sort[0]?._script?.script?.source ?? '').includes("== 'NEW'");

  it('shows new parts first in a wear category', async () => {
    // Live on 2026-12-25: "Brake Pads" opened with used pads photographed on
    // wrecked cars, because the page was ordered newest first.
    const sort = await sortOf({ category: 'Brake Pads', sort: 'recommended' });
    expect(leadsWithNew(sort)).toBe(true);
    expect(sort[0]._script.order).toBe('desc');
    expect(sort[0]._script.nested.path).toBe('offers');
    expect(sort[1]).toEqual({ hasImage: { order: 'desc', missing: '_last' } });
    // Then clear covers, one listing per source and category in turn, newest.
    expect(sort[2]).toEqual({
      coverGrade: { order: 'desc', missing: 1, unmapped_type: 'byte' },
    });
    expect(sort[3]).toEqual({
      browseSlot: {
        order: 'asc',
        missing: '_last',
        unmapped_type: 'integer',
      },
    });
    expect(sort[4]).toEqual({ createdAt: { order: 'desc' } });
    expect(sort[5]).toEqual({ id: { order: 'asc' } });
  });

  it('does not reorder by condition outside wear categories, or when a condition is chosen', async () => {
    for (const opts of [
      { category: 'Headlights', sort: 'recommended' as const },
      { category: ['Brake Pads', 'Headlights'], sort: 'recommended' as const },
      { make: 'BMW', sort: 'recommended' as const },
      { category: 'Brake Pads', condition: 'USED', sort: 'recommended' as const },
    ]) {
      const sort = await sortOf(opts);
      expect(leadsWithNew(sort)).toBe(false);
      expect(sort[0]).toEqual({ hasImage: { order: 'desc', missing: '_last' } });
    }
  });

  it('leaves the orders a buyer chooses alone', async () => {
    expect(await sortOf({ category: 'Brake Pads', sort: 'newest' })).toEqual([
      { createdAt: { order: 'desc' } },
      { id: { order: 'asc' } },
    ]);
    const price = await sortOf({ category: 'Brake Pads', sort: 'price_asc' });
    expect(String(price[0]._script.script.source)).toContain("doc['offers.price']");
  });

  it('means Best match when there is a search term', async () => {
    const sort = await sortOf({ q: 'brake pads', category: 'Brake Pads', sort: 'recommended' });
    expect(sort[0]).toEqual({ _score: { order: 'desc' } });
  });
});
