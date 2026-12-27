import { OpenSearchService } from './opensearch.service';

/**
 * The legacy browse writer decides what buyers see for a part. These tests pin
 * the rule that ended offers and suspended sellers' offers leave the document,
 * and that a part with no such offers loses it.
 */
function build() {
  const client = {
    get: jest.fn().mockResolvedValue({ body: {} }),
    index: jest.fn().mockResolvedValue({}),
    delete: jest.fn().mockResolvedValue({}),
  };
  const service = new OpenSearchService();
  Object.assign(service, { client });
  return { service, client };
}

const activeOffer = {
  id: 'o-live',
  sellerId: 's-live',
  sellerName: 'Blackline Auto Parts',
  price: 99,
  condition: 'USED',
  sourceTag: 'BLACKLINE',
  status: 'ACTIVE',
  seller: { name: 'Blackline Auto Parts', onboardingStatus: 'ACTIVE' },
  inventory: [{ quantity: 2 }],
};

const endedOffer = {
  ...activeOffer,
  id: 'o-ended',
  sellerId: 's-ended',
  sellerName: 'Ended Seller',
  status: 'INACTIVE',
  seller: { name: 'Ended Seller', onboardingStatus: 'ACTIVE' },
};

const suspendedOffer = {
  ...activeOffer,
  id: 'o-suspended',
  sellerId: 's-suspended',
  sellerName: 'Suspended Seller',
  seller: { name: 'Suspended Seller', onboardingStatus: 'SUSPENDED' },
};

const part = (offers: unknown[]) => ({
  id: 'p1',
  title: 'Front bumper cover',
  brand: 'BMW',
  partNumbers: [],
  offers,
});

describe('OpenSearchService legacy browse writes', () => {
  it('indexes only ACTIVE offers from ACTIVE sellers', async () => {
    const { service, client } = build();

    await service.indexPart(part([activeOffer, endedOffer, suspendedOffer]));

    expect(client.index).toHaveBeenCalledTimes(1);
    const body = client.index.mock.calls[0][0].body;
    expect(body.offers.map((o: { id: string }) => o.id)).toEqual(['o-live']);
  });

  it('removes the document when no offer is left to show', async () => {
    const { service, client } = build();

    await service.indexPart(part([endedOffer, suspendedOffer]));

    expect(client.index).not.toHaveBeenCalled();
    expect(client.delete).toHaveBeenCalledWith({
      index: 'canonical_parts',
      id: 'p1',
    });
  });

  it('rethrows a failed write when asked, and only logs it otherwise', async () => {
    const { service, client } = build();
    client.index.mockRejectedValue(new Error('opensearch unavailable'));

    await expect(
      service.indexPart(part([activeOffer]), { throwOnError: true }),
    ).rejects.toThrow('opensearch unavailable');
    await expect(
      service.indexPart(part([activeOffer])),
    ).resolves.toBeUndefined();
  });

  it('leaves out an offer with no stock, and keeps the offers that have some', async () => {
    const { service, client } = build();
    const soldOut = {
      ...activeOffer,
      id: 'o-sold-out',
      sellerId: 's-sold',
      inventory: [{ quantity: 0 }],
    };

    await service.indexPart(part([soldOut, activeOffer]));

    const body = client.index.mock.calls[0][0].body;
    expect(body.offers.map((o: { id: string }) => o.id)).toEqual(['o-live']);
  });

  it("counts an offer's stock across all its rows, as the cart does", async () => {
    const { service, client } = build();
    const splitStock = {
      ...activeOffer,
      id: 'o-split',
      inventory: [{ quantity: 0 }, { quantity: 3 }],
    };

    await service.indexPart(part([splitStock]));

    const body = client.index.mock.calls[0][0].body;
    expect(body.offers.map((o: { id: string }) => o.id)).toEqual(['o-split']);
  });

  it('removes the document when every offer has sold out', async () => {
    const { service, client } = build();

    await service.indexPart(part([{ ...activeOffer, inventory: [] }]));

    expect(client.index).not.toHaveBeenCalled();
    expect(client.delete).toHaveBeenCalledWith({
      index: 'canonical_parts',
      id: 'p1',
    });
  });

  it('refuses an offer whose stock rows were not loaded, rather than guessing', async () => {
    const { service, client } = build();

    await expect(
      service.indexPart(part([{ ...activeOffer, inventory: undefined }]), {
        throwOnError: true,
      }),
    ).rejects.toThrow('loaded without its stock rows');
    expect(client.index).not.toHaveBeenCalled();
    expect(client.delete).not.toHaveBeenCalled();
  });
  it('indexes a title-parsed vehicle with no fitment rows, and keeps its make for the make facet', async () => {
    const { service, client } = build();

    await service.indexPart(
      {
        ...part([activeOffer]),
        compatibility: {
          source: 'title_parse',
          vehicle: { make: 'BMW', model: '3 Series', yearFrom: 2012, yearTo: 2018 },
        },
        // The title-parsed fitment as processRow stores it: D level, not buyer-verified.
        fitments: [{ vehicleConfigId: 'vc1', evidenceLevel: 'D', confidence: 0.5 }],
      },
      { throwOnError: true },
    );

    const body = client.index.mock.calls[0][0].body;
    expect(body.compatibility).toBeNull();
    expect(body.fitments).toEqual([]);
    expect(body.makes).toEqual(['BMW']);
  });
});

describe('OpenSearchService.removePart', () => {
  it('treats a missing document as already removed', async () => {
    const { service, client } = build();
    client.delete.mockRejectedValue(
      Object.assign(new Error('not found'), { meta: { statusCode: 404 } }),
    );

    await expect(
      service.removePart('p1', { throwOnError: true }),
    ).resolves.toBeUndefined();
  });

  it('raises other failures when asked', async () => {
    const { service, client } = build();
    client.delete.mockRejectedValue(
      Object.assign(new Error('service unavailable'), {
        meta: { statusCode: 503 },
      }),
    );

    await expect(
      service.removePart('p1', { throwOnError: true }),
    ).rejects.toThrow('service unavailable');
  });
});

describe('OpenSearchService browse rank on a write', () => {
  const ranked = { imageUrls: ['a.jpg'], coverGrade: 0, browseSlot: 7 };
  const write = async (imageUrls: string[]) => {
    const { service, client } = build();
    client.get.mockResolvedValue({ body: { _source: ranked } });
    await service.indexPart({ ...part([activeOffer]), imageUrls });
    return client.index.mock.calls[0][0].body;
  };

  it('keeps the rank while the cover photo is the same', async () => {
    await expect(write(['a.jpg', 'b.jpg'])).resolves.toMatchObject({
      coverGrade: 0,
      browseSlot: 7,
    });
  });

  it('drops the rank when the cover photo changed', async () => {
    const body = await write(['b.jpg']);
    expect(body).not.toHaveProperty('coverGrade');
    expect(body).not.toHaveProperty('browseSlot');
  });

  it('writes a part that has no document yet', async () => {
    const { service, client } = build();
    client.get.mockRejectedValue({ meta: { statusCode: 404 } });
    await service.indexPart(part([activeOffer]));
    expect(client.index).toHaveBeenCalledTimes(1);
  });
});
