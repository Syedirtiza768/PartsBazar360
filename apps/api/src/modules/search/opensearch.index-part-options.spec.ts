import { errors } from '@opensearch-project/opensearch';
import { CATALOG_HIDDEN_KEY } from '@repo/catalog-contracts';
import { IMPORT_INDEX_REQUEST_OPTIONS } from './import-index-breaker';
import { OpenSearchService } from './opensearch.service';

/**
 * An import's legacy write is bounded by per-request options (PB-D-19). These tests pin that the
 * options reach the client, that a write without them calls the client exactly as before, and that
 * throwOnError lets a failure reach the caller while the default still logs it and carries on.
 */
function build() {
  const client = {
    get: jest.fn().mockResolvedValue({ body: {} }),
    index: jest.fn().mockResolvedValue({}),
    delete: jest.fn().mockResolvedValue({}),
  };
  const service = new OpenSearchService();
  Object.assign(service, { client });
  const errorLog = jest
    .spyOn(service['logger'], 'error')
    .mockImplementation(() => undefined);
  return { service, client, errorLog };
}

const visibleOffer = {
  id: 'o1',
  sellerId: 's1',
  sellerName: 'Blackline Auto Parts',
  price: 99,
  condition: 'USED',
  sourceTag: 'BLACKLINE',
  status: 'ACTIVE',
  seller: { name: 'Blackline Auto Parts', onboardingStatus: 'ACTIVE' },
  inventory: [{ quantity: 2 }],
};

const part = (offers: unknown[]) => ({
  id: 'p1',
  title: 'Front bumper cover',
  brand: 'BMW',
  partNumbers: [],
  offers,
});

const IMPORT = {
  throwOnError: true,
  requestOptions: IMPORT_INDEX_REQUEST_OPTIONS,
};

describe('OpenSearchService import write options', () => {
  it('passes the request options to the index call as its second argument', async () => {
    const { service, client } = build();

    await service.indexPart(part([visibleOffer]), IMPORT);

    expect(client.index).toHaveBeenCalledTimes(1);
    const [params, options] = client.index.mock.calls[0];
    expect(params).toEqual(expect.objectContaining({ id: 'p1' }));
    expect(options).toEqual({ requestTimeout: 10_000, maxRetries: 0 });
  });

  it('calls the index with one argument when no request options are given, as before', async () => {
    const { service, client } = build();

    await service.indexPart(part([visibleOffer]));

    expect(client.index.mock.calls[0]).toHaveLength(1);
  });

  it('passes the request options to the delete when the part has no visible offers', async () => {
    const { service, client } = build();

    await service.indexPart(part([]), IMPORT);

    expect(client.index).not.toHaveBeenCalled();
    expect(client.delete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p1' }),
      { requestTimeout: 10_000, maxRetries: 0 },
    );
  });

  it('with throwOnError, a failed index write reaches the caller', async () => {
    const { service, client } = build();
    client.index.mockRejectedValue(new Error('Request timed out'));

    await expect(
      service.indexPart(part([visibleOffer]), IMPORT),
    ).rejects.toThrow('Request timed out');
  });

  it('without throwOnError, a failed index write is logged and not thrown, as before', async () => {
    const { service, client, errorLog } = build();
    client.index.mockRejectedValue(new Error('Request timed out'));

    await expect(
      service.indexPart(part([visibleOffer])),
    ).resolves.toBeUndefined();
    expect(errorLog).toHaveBeenCalledWith(
      'Failed to index part p1',
      expect.any(String),
    );
  });

  it('with throwOnError, a delete that finds no document is still not an error', async () => {
    const { service, client } = build();
    client.delete.mockRejectedValue(
      Object.assign(new Error('not found'), { meta: { statusCode: 404 } }),
    );

    await expect(service.indexPart(part([]), IMPORT)).resolves.toBeUndefined();
  });

  it('with throwOnError, a delete the index refuses reaches the caller', async () => {
    const { service, client } = build();
    const refusal = new errors.ResponseError({
      statusCode: 503,
      body: {},
      headers: {},
    } as any);
    client.delete.mockRejectedValue(refusal);

    await expect(service.indexPart(part([]), IMPORT)).rejects.toBe(refusal);
  });

  it('a catalog-hidden part is removed with the same request options', async () => {
    const { service, client } = build();

    await service.indexPart(
      {
        ...part([visibleOffer]),
        itemSpecifics: { [CATALOG_HIDDEN_KEY]: true },
      },
      IMPORT,
    );

    expect(client.index).not.toHaveBeenCalled();
    expect(client.delete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p1' }),
      { requestTimeout: 10_000, maxRetries: 0 },
    );
  });

  it('with throwOnError, a delete refused on the catalog-hidden path reaches the caller', async () => {
    const { service, client } = build();
    const refusal = new errors.ResponseError({
      statusCode: 503,
      body: {},
      headers: {},
    } as any);
    client.delete.mockRejectedValue(refusal);

    await expect(
      service.indexPart(
        {
          ...part([visibleOffer]),
          itemSpecifics: { [CATALOG_HIDDEN_KEY]: true },
        },
        IMPORT,
      ),
    ).rejects.toBe(refusal);
  });
});
