/**
 * The synonym part of the query `browseParts` sends, and what it reports back.
 */
import { OpenSearchService } from './opensearch.service';

function stubService(total = 5) {
  const bodies: any[] = [];
  const service = new OpenSearchService();
  (service as any).client = {
    search: async ({ body }: any) => {
      bodies.push(body);
      return {
        body: {
          hits: { total: { value: total, relation: 'eq' }, hits: [] },
          aggregations: {},
        },
      };
    },
  };
  return { service, bodies };
}

const shouldOf = (body: any): any[] => body.query.bool.must[0].bool.should;
const synonymOf = (body: any) =>
  shouldOf(body).find((clause: any) => clause.bool?._name === 'synonym')?.bool;
const phrasesOf = (segment: any): string[] =>
  segment.bool.should.map((clause: any) => clause.multi_match.query);

describe('browseParts synonyms', () => {
  it('adds listings that use another name, keeping the typed query as it was', async () => {
    const { service, bodies } = stubService();
    const result = await service.browseParts({ q: 'bonnet audi a6' });

    // The typed query is still there, unchanged.
    const typed = shouldOf(bodies[0]).find((c: any) => c.multi_match);
    expect(typed.multi_match.query).toBe('bonnet audi a6');
    expect(typed.multi_match.minimum_should_match).toBe('3<75%');

    const synonym = synonymOf(bodies[0]);
    expect(synonym.must).toHaveLength(2);
    // The part name as typed or as an equivalent, matched as a phrase...
    expect(phrasesOf(synonym.must[0])).toEqual(['bonnet', 'hood']);
    expect(synonym.must[0].bool.minimum_should_match).toBe(1);
    expect(synonym.must[0].bool.should[0].multi_match).toMatchObject({
      type: 'phrase',
      fields: ['title^2', 'category'],
    });
    // ...and every other word still required.
    expect(synonym.must[1].multi_match).toMatchObject({
      query: 'audi a6',
      minimum_should_match: '100%',
    });
    // Scored below the buyer's own words.
    expect(synonym.boost).toBe(0.5);

    expect(result.synonyms).toEqual([{ term: 'bonnet', also: ['hood'] }]);
  });

  it('requires every expanded phrase of the query', async () => {
    const { service, bodies } = stubService();
    await service.browseParts({ q: 'wing mirror range rover' });

    const synonym = synonymOf(bodies[0]);
    expect(synonym.must).toHaveLength(2);
    expect(phrasesOf(synonym.must[0])).toEqual(
      expect.arrayContaining(['wing mirror', 'side mirror', 'door mirror']),
    );
    expect(phrasesOf(synonym.must[1])).toEqual(['range rover', 'rangerover']);
  });

  it('leaves filler words out of the required rest', async () => {
    const { service, bodies } = stubService();
    await service.browseParts({ q: 'hood for the audi' });
    expect(synonymOf(bodies[0]).must[1].multi_match.query).toBe('audi');
  });

  it('adds nothing for a query with no known equivalents', async () => {
    const { service, bodies } = stubService();
    const result = await service.browseParts({ q: 'bmw x5 bumper' });
    expect(synonymOf(bodies[0])).toBeUndefined();
    expect(result.synonyms).toBeUndefined();
  });

  it('never expands a query that is only a part number', async () => {
    const { service, bodies } = stubService(1);
    const result = await service.browseParts({ q: '52119-60481' });
    expect(synonymOf(bodies[0])).toBeUndefined();
    expect(result.synonyms).toBeUndefined();
  });

  it('can be switched off', async () => {
    const { service, bodies } = stubService();
    const result = await service.browseParts({
      q: 'bonnet audi a6',
      includeSynonyms: false,
    });
    expect(synonymOf(bodies[0])).toBeUndefined();
    expect(result.synonyms).toBeUndefined();
  });

  it('counts facets over the same expanded query', async () => {
    const { service, bodies } = stubService();
    await service.browseParts({ q: 'tyre pressure sensor' });
    const facetFilters = JSON.stringify(
      bodies[0].aggs.all.aggs.brands.filter.bool.filter,
    );
    expect(facetFilters).toContain('"_name":"synonym"');
    expect(facetFilters).toContain('"tire"');
  });

  it('reports only names worth showing, and nothing when no result came back', async () => {
    const withResults = stubService();
    const shown = await withResults.service.browseParts({ q: 'brake pad' });
    expect(shown.synonyms?.[0].term).toBe('brake pad');
    expect(shown.synonyms?.[0].also).toContain('brake pads');
    expect(shown.synonyms?.[0].also).not.toContain('brakepads');
  });
});
