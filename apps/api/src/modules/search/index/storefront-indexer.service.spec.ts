import { StorefrontIndexerService } from './storefront-indexer.service';
import { STOREFRONT_INDEX } from './storefront-index.schema';
import { SearchOutboxService } from './search-outbox.service';

const visiblePart = (over: Record<string, unknown> = {}) => ({
  id: 'part-1',
  title: 'Toyota Camry Brake Pad 04465-33471',
  brand: 'Toyota',
  category: 'Brakes',
  manufacturerPartNumber: '04465-33471',
  oeNumbers: [],
  imageUrls: [],
  compatibility: null,
  itemSpecifics: null,
  createdAt: new Date('2026-08-01T00:00:00.000Z'),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  offers: [
    {
      id: 'offer-1',
      sellerId: 'seller-1',
      price: 100,
      currency: 'USD',
      condition: 'USED',
      status: 'ACTIVE',
      seller: { name: 'Acme Parts', onboardingStatus: 'ACTIVE' },
    },
  ],
  partNumbers: [],
  fitments: [],
  ...over,
});

function makeService(
  over: { parts?: any[]; exists?: boolean; indexThrows?: boolean } = {},
) {
  const prisma = {
    canonicalPart: { findMany: jest.fn(async () => over.parts ?? []) },
    vehicleConfiguration: { findMany: jest.fn(async () => []) },
    vehicleModel: { findMany: jest.fn(async () => []) },
  } as any;
  const client = {
    indices: { exists: jest.fn(async () => ({ body: over.exists ?? true })) },
    index: jest.fn(async () => {
      if (over.indexThrows) throw new Error('mapping set to strict');
      return { body: {} };
    }),
    delete: jest.fn(async () => ({ body: {} })),
  };
  const service = new StorefrontIndexerService(prisma);
  (service as any).client = client;
  (service as any).logger = { warn: jest.fn(), log: jest.fn() };
  return { service, client, prisma, warn: (service as any).logger.warn };
}

describe('StorefrontIndexerService', () => {
  const previous = process.env.STOREFRONT_INDEX_SHADOW_WRITE;
  afterEach(() => {
    if (previous === undefined)
      delete process.env.STOREFRONT_INDEX_SHADOW_WRITE;
    else process.env.STOREFRONT_INDEX_SHADOW_WRITE = previous;
  });

  it('does nothing at all unless the shadow write is switched on', async () => {
    delete process.env.STOREFRONT_INDEX_SHADOW_WRITE;
    const { service, client, prisma } = makeService({ parts: [visiblePart()] });

    await service.shadow('part-1', 'UPSERT');
    await service.shadow('part-1', 'DELETE');

    expect(service.enabled).toBe(false);
    expect(client.indices.exists).not.toHaveBeenCalled();
    expect(client.index).not.toHaveBeenCalled();
    expect(client.delete).not.toHaveBeenCalled();
    expect(prisma.canonicalPart.findMany).not.toHaveBeenCalled();
  });

  it('writes the part’s document to canonical_parts_v4 when on', async () => {
    process.env.STOREFRONT_INDEX_SHADOW_WRITE = '1';
    const { service, client } = makeService({ parts: [visiblePart()] });

    await service.shadow('part-1', 'UPSERT');

    expect(client.index).toHaveBeenCalledTimes(1);
    const call = (client.index.mock.calls[0] as any[])[0];
    expect(call.index).toBe(STOREFRONT_INDEX);
    expect(call.id).toBe('part-1');
    expect(call.body.searchNumbers).toEqual(['0446533471']);
  });

  it('never writes to an index that does not exist', async () => {
    process.env.STOREFRONT_INDEX_SHADOW_WRITE = '1';
    const { service, client } = makeService({
      parts: [visiblePart()],
      exists: false,
    });

    expect(await service.indexPart('part-1')).toBe('SKIPPED');
    await service.shadow('part-1', 'UPSERT');
    await service.shadow('part-1', 'DELETE');

    expect(client.index).not.toHaveBeenCalled();
    expect(client.delete).not.toHaveBeenCalled();
    // looked once, then believed for a minute
    expect(client.indices.exists).toHaveBeenCalledTimes(1);
  });

  it('removes the document when the part is gone or has no visible offer', async () => {
    process.env.STOREFRONT_INDEX_SHADOW_WRITE = '1';
    const gone = makeService({ parts: [] });
    expect(await gone.service.indexPart('part-1')).toBe('DELETED');
    expect(gone.client.delete).toHaveBeenCalledWith({
      index: STOREFRONT_INDEX,
      id: 'part-1',
    });

    const unlisted = makeService({ parts: [visiblePart({ offers: [] })] });
    expect(await unlisted.service.indexPart('part-1')).toBe('DELETED');
    expect(unlisted.client.index).not.toHaveBeenCalled();
  });

  it('treats an already absent document as removed', async () => {
    const { service, client } = makeService();
    client.delete.mockRejectedValueOnce({ meta: { statusCode: 404 } });
    await expect(service.removePart('part-1')).resolves.toBeUndefined();
    client.delete.mockRejectedValueOnce({ meta: { statusCode: 503 } });
    await expect(service.removePart('part-1')).rejects.toBeDefined();
  });

  it('swallows a failed shadow write and says so', async () => {
    process.env.STOREFRONT_INDEX_SHADOW_WRITE = '1';
    const { service, warn } = makeService({
      parts: [visiblePart()],
      indexThrows: true,
    });

    await expect(service.shadow('part-1', 'UPSERT')).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('mapping set to strict');
    // the direct call still throws, for a caller that wants to know
    await expect(service.indexPart('part-1')).rejects.toThrow(
      'mapping set to strict',
    );
  });
});

describe('search outbox with the shadow writer', () => {
  const outboxRow = {
    id: 'row-1',
    entityId: 'part-1',
    operation: 'UPSERT',
    status: 'PENDING',
    attempts: 0,
    availableAt: new Date(0),
  };

  function makeOutbox(indexPart: () => Promise<string>) {
    const store = [{ ...outboxRow }];
    const prisma = {
      searchOutbox: {
        findMany: jest.fn(async ({ where }: any) =>
          store.filter((row) => row.status === where.status),
        ),
        updateMany: jest.fn(async ({ where, data }: any) => {
          let count = 0;
          for (const row of store) {
            if (where.id?.in && !where.id.in.includes(row.id)) continue;
            if (where.status && row.status !== where.status) continue;
            Object.assign(row, data);
            count++;
          }
          return { count };
        }),
      },
    } as any;
    const indexer = { indexPart: jest.fn(indexPart), removePart: jest.fn() };
    const storefront = { shadow: jest.fn(async () => undefined) };
    const outbox = new SearchOutboxService(
      prisma,
      indexer as any,
      storefront as any,
    );
    return { outbox, store, storefront };
  }

  it('shadows a part after the live index write succeeded', async () => {
    const { outbox, store, storefront } = makeOutbox(async () => 'INDEXED');
    const result = await outbox.drain();
    expect(result.indexed).toBe(1);
    expect(storefront.shadow).toHaveBeenCalledWith('part-1', 'UPSERT');
    expect(store[0].status).toBe('DONE');
  });

  it('does not shadow a part whose live index write failed', async () => {
    const { outbox, store, storefront } = makeOutbox(async () => {
      throw new Error('opensearch down');
    });
    const result = await outbox.drain();
    expect(result.retried).toBe(1);
    expect(storefront.shadow).not.toHaveBeenCalled();
    expect(store[0].status).toBe('PENDING');
  });

  it('still works with no shadow writer', async () => {
    const prisma = {
      searchOutbox: {
        findMany: jest.fn(async () => [{ ...outboxRow }]),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    } as any;
    const outbox = new SearchOutboxService(prisma, {
      indexPart: jest.fn(async () => 'INDEXED'),
    } as any);
    await expect(outbox.drain()).resolves.toMatchObject({ indexed: 1 });
  });
});
