import { OpenSearchService } from './opensearch.service';

/** Stub client that pages a composite aggregation, two buckets per page. */
function stubService(pages: Array<Array<[string, number]>>) {
  const bodies: any[] = [];
  const service = new OpenSearchService();
  (service as any).client = {
    search: async ({ body }: any) => {
      bodies.push(body);
      const index = bodies.length - 1;
      const buckets = (pages[index] ?? []).map(([id, count]) => ({
        key: { id },
        doc_count: count,
      }));
      const last = buckets[buckets.length - 1];
      return {
        body: {
          aggregations: {
            configs: {
              buckets,
              ...(last && index < pages.length - 1
                ? { after_key: { id: last.key.id } }
                : {}),
            },
          },
        },
      };
    },
  };
  return { service, bodies };
}

describe('vehicleConfigPartCounts', () => {
  it('pages through every configuration and returns part counts', async () => {
    const { service, bodies } = stubService([
      [
        ['cfg-a', 58],
        ['cfg-b', 3],
      ],
      [['cfg-c', 240]],
    ]);
    const counts = await service.vehicleConfigPartCounts();
    expect([...counts.entries()]).toEqual([
      ['cfg-a', 58],
      ['cfg-b', 3],
      ['cfg-c', 240],
    ]);
    expect(bodies).toHaveLength(2);
    expect(bodies[0].aggs.configs.composite.after).toBeUndefined();
    expect(bodies[1].aggs.configs.composite.after).toEqual({ id: 'cfg-b' });
  });

  it('counts only buyer-visible parts, on the field vehicle search filters', async () => {
    const { service, bodies } = stubService([[['cfg-a', 1]]]);
    await service.vehicleConfigPartCounts();
    const body = bodies[0];
    expect(body.size).toBe(0);
    expect(body.aggs.configs.composite.sources).toEqual([
      { id: { terms: { field: 'fitments' } } },
    ]);
    const filters = body.query.bool.filter;
    expect(filters[0].nested.path).toBe('offers');
    expect(filters[0].nested.query.bool.filter).toEqual([
      { exists: { field: 'offers.sellerId' } },
    ]);
    // The payment-test part is excluded, as in browse.
    expect(filters[1].bool.must_not).toBeDefined();
  });

  it('returns an empty map when the index has no fitments', async () => {
    const { service } = stubService([[]]);
    expect((await service.vehicleConfigPartCounts()).size).toBe(0);
  });
});
