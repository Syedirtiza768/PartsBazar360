import {
  BROWSE_REFRESH_PARTS_JOB,
  BROWSE_REFRESH_SELLER_JOB,
  LEGACY_BROWSE_PART_INCLUDE,
  LegacyBrowseRefreshService,
} from './legacy-browse-refresh.service';

const blacklineSeller = {
  name: 'Blackline Auto Parts',
  onboardingStatus: 'ACTIVE',
};

function offer(over: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    canonicalPartId: 'p1',
    sellerId: 's1',
    sellerName: 'Blackline Auto Parts',
    price: '99.50',
    condition: 'USED',
    sourceTag: 'BLACKLINE',
    status: 'ACTIVE',
    seller: blacklineSeller,
    ...over,
  };
}

function build() {
  const prisma = {
    canonicalPart: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'p1',
        title: 'Front bumper cover',
        partNumbers: [],
      }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    sellerOffer: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const opensearch = {
    indexPart: jest.fn().mockResolvedValue(undefined),
    removePart: jest.fn().mockResolvedValue(undefined),
  };
  const queue = { add: jest.fn().mockResolvedValue({ id: 'job-1' }) };
  const service = new LegacyBrowseRefreshService(
    prisma as never,
    opensearch as never,
    queue as never,
  );
  return { service, prisma, opensearch, queue };
}

describe('LegacyBrowseRefreshService', () => {
  it('loads every offer of a part with its seller, and prices as numbers', async () => {
    const { service, prisma } = build();
    prisma.sellerOffer.findMany.mockResolvedValue([offer({ price: '99.50' })]);

    const offers = await service.loadBrowseOffers('p1');

    expect(prisma.sellerOffer.findMany).toHaveBeenCalledWith({
      where: { canonicalPartId: 'p1' },
      include: { seller: true, inventory: { select: { quantity: true } } },
    });
    expect(offers[0]).toMatchObject({
      id: 'o1',
      price: 99.5,
      seller: blacklineSeller,
    });
  });

  it("writes the part with all of its offers, not only one seller's offer", async () => {
    const { service, prisma, opensearch } = build();
    prisma.sellerOffer.findMany.mockResolvedValue([
      offer({ id: 'o1', sellerId: 's1' }),
      offer({
        id: 'o2',
        sellerId: 's2',
        sellerName: 'Salvage Auto',
        seller: { name: 'Salvage Auto', onboardingStatus: 'ACTIVE' },
        price: '120',
      }),
    ]);

    await expect(service.refreshParts(['p1'])).resolves.toEqual({
      indexed: 1,
      removed: 0,
    });

    const [part, options] = opensearch.indexPart.mock.calls[0];
    expect(part.id).toBe('p1');
    expect(part.offers.map((o: { id: string }) => o.id)).toEqual(['o1', 'o2']);
    expect(options).toEqual({ throwOnError: true });
  });

  it('loads the fitment rows and part numbers the document needs, with their evidence', async () => {
    const { service, prisma } = build();

    await service.refreshParts(['p1']);

    expect(prisma.canonicalPart.findUnique).toHaveBeenCalledWith({
      where: { id: 'p1' },
      include: LEGACY_BROWSE_PART_INCLUDE,
    });
    expect(LEGACY_BROWSE_PART_INCLUDE.fitments.select).toEqual({
      vehicleConfigId: true,
      evidenceLevel: true,
      confidence: true,
      source: true,
    });
  });

  it('removes the document of a part that no longer exists', async () => {
    const { service, prisma, opensearch } = build();
    prisma.canonicalPart.findUnique.mockResolvedValue(null);

    await expect(service.refreshParts(['gone'])).resolves.toEqual({
      indexed: 0,
      removed: 1,
    });
    expect(opensearch.removePart).toHaveBeenCalledWith('gone', {
      throwOnError: true,
    });
    expect(opensearch.indexPart).not.toHaveBeenCalled();
  });

  it('keeps going after one part fails, then throws so the job is retried', async () => {
    const { service, prisma, opensearch } = build();
    prisma.canonicalPart.findUnique.mockImplementation(
      ({ where }: { where: { id: string } }) =>
        where.id === 'bad'
          ? Promise.reject(new Error('database unavailable'))
          : Promise.resolve({ id: where.id, partNumbers: [] }),
    );

    await expect(service.refreshParts(['bad', 'good'])).rejects.toThrow(
      'first: bad',
    );
    expect(opensearch.indexPart).toHaveBeenCalledTimes(1);
    expect(opensearch.indexPart.mock.calls[0][0].id).toBe('good');
  });

  it('rebuilds each part on its own and reports failures instead of throwing', async () => {
    const { service, prisma, opensearch } = build();
    prisma.canonicalPart.findUnique.mockImplementation(
      ({ where }: { where: { id: string } }) =>
        where.id === 'bad'
          ? Promise.reject(new Error('database unavailable'))
          : Promise.resolve({ id: where.id, partNumbers: [] }),
    );

    await expect(service.refreshEach(['good', 'bad', 'good'])).resolves.toEqual(
      { indexed: 1, removed: 0, failed: ['bad'] },
    );
    expect(opensearch.indexPart).toHaveBeenCalledTimes(1);
  });

  it('queues rebuilds in jobs of 500 parts, each part once', async () => {
    const { service, queue } = build();
    const ids = Array.from({ length: 1200 }, (_, i) => `p${i}`);
    ids.push('p0');

    await expect(service.enqueueParts(ids)).resolves.toBe(1200);

    expect(queue.add).toHaveBeenCalledTimes(3);
    expect(queue.add.mock.calls.map((call) => call[1].partIds.length)).toEqual([
      500, 500, 200,
    ]);
    for (const call of queue.add.mock.calls) {
      expect(call[0]).toBe(BROWSE_REFRESH_PARTS_JOB);
      expect(call[2]).toMatchObject({ attempts: 5, removeOnComplete: true });
    }
  });

  it('queues nothing when there are no parts', async () => {
    const { service, queue } = build();

    await expect(service.enqueueParts([])).resolves.toBe(0);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('queues a rebuild of a whole seller', async () => {
    const { service, queue } = build();

    await service.enqueueSeller('s1');

    expect(queue.add).toHaveBeenCalledWith(
      BROWSE_REFRESH_SELLER_JOB,
      { sellerId: 's1' },
      expect.objectContaining({ attempts: 5 }),
    );
  });

  it('rebuilds every part of a seller, in batches, and reports the total', async () => {
    const { service, prisma, opensearch } = build();
    prisma.canonicalPart.findMany
      .mockResolvedValueOnce([{ id: 'a' }, { id: 'b' }])
      .mockResolvedValueOnce([{ id: 'c' }])
      .mockResolvedValueOnce([]);
    prisma.canonicalPart.findUnique.mockImplementation(
      ({ where }: { where: { id: string } }) =>
        Promise.resolve({ id: where.id, partNumbers: [] }),
    );

    await expect(service.refreshSeller('s1')).resolves.toEqual({ parts: 3 });

    expect(opensearch.indexPart.mock.calls.map((call) => call[0].id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(prisma.canonicalPart.findMany.mock.calls[1][0]).toMatchObject({
      where: { offers: { some: { sellerId: 's1' } } },
      cursor: { id: 'b' },
      skip: 1,
    });
  });
});
