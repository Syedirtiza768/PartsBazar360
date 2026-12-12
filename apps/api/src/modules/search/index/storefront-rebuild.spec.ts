import { STOREFRONT_INDEX } from './storefront-index.schema';
import {
  VehicleNames,
  changedPartIds,
  eligiblePartIds,
  loadStorefrontParts,
} from './storefront-part.loader';
import {
  describeRebuild,
  maskForReport,
  runStorefrontRebuild,
  writableIndex,
} from './storefront-rebuild';

// ─── A database that can only be read ───────────────────────────────────────

const seller = { name: 'Acme Parts', onboardingStatus: 'ACTIVE' };

const partRow = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `Toyota Camry Brake Pad ${id}`,
  brand: 'Toyota',
  category: 'Brakes',
  categoryGroup: null,
  partType: 'SALVAGE_OEM',
  partSource: 'OEM',
  qualityTier: 'USED',
  fitmentStatus: 'CONFIRMED',
  fitmentConfidence: 0.9,
  manufacturerPartNumber: `04465-${id}`,
  genuineOemPartNumber: null,
  oeNumbers: [],
  imageUrls: ['https://example.test/a.jpg'],
  listingUrl: null,
  ebayItemId: null,
  compatibility: null,
  itemSpecifics: null,
  createdAt: new Date('2026-08-01T00:00:00.000Z'),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  offers: [
    {
      id: `offer-${id}`,
      sellerId: 'seller-1',
      price: 100,
      currency: 'USD',
      condition: 'USED',
      partSource: 'OEM',
      qualityTier: 'USED',
      sourceTag: 'SAL',
      status: 'ACTIVE',
      seller,
    },
  ],
  partNumbers: [],
  fitments: [
    {
      vehicleConfigId: 'cfg-1',
      evidenceLevel: 'B',
      confidence: 0.9,
      source: 'EBAY_MVL',
    },
  ],
  ...over,
});

function makeDb(
  parts: any[],
  extra: {
    eligible?: string[];
    changed?: Partial<Record<string, string[]>>;
  } = {},
) {
  const calls: string[] = [];
  const eligible = extra.eligible ?? parts.map((part) => part.id);
  const changed = extra.changed ?? {};
  const table = (name: string, findMany: (args: any) => any[]) =>
    // Anything but findMany is a write, or a read this job should not need.
    new Proxy(
      {},
      {
        get: (_target, method: string) => {
          if (method !== 'findMany')
            throw new Error(`${name}.${method} must not be called`);
          return async (args: any) => {
            calls.push(name);
            return findMany(args);
          };
        },
      },
    );
  const db = {
    canonicalPart: table('canonicalPart', (args) =>
      args.where?.id?.in
        ? parts.filter((part) => args.where.id.in.includes(part.id))
        : (changed.parts ?? []).map((id) => ({ id })),
    ),
    sellerOffer: table('sellerOffer', (args) =>
      (args.where?.status ? eligible : (changed.offers ?? [])).map((id) => ({
        canonicalPartId: id,
      })),
    ),
    fitment: table('fitment', () =>
      (changed.fitments ?? []).map((id) => ({ canonicalPartId: id })),
    ),
    catalogPartNumber: table('catalogPartNumber', () =>
      (changed.numbers ?? []).map((id) => ({ canonicalPartId: id })),
    ),
    vehicleConfiguration: table('vehicleConfiguration', (args) =>
      args.where.id.in
        .filter((id: string) => id === 'cfg-1')
        .map((id: string) => ({
          id,
          generation: {
            startYear: 2018,
            endYear: 2019,
            model: { name: 'Camry', make: { name: 'Toyota' } },
          },
        })),
    ),
    vehicleModel: table('vehicleModel', () => [
      { name: 'Camry', make: { name: 'Toyota' } },
      { name: 'S-Class', make: { name: 'Mercedes' } },
    ]),
  } as any;
  return { db, calls };
}

// ─── An OpenSearch that records what it was asked ───────────────────────────

function makeClient(
  over: {
    exists?: boolean;
    existing?: string[];
    refuse?: string[];
    bulkThrows?: boolean;
  } = {},
) {
  const stored = new Set(over.existing ?? []);
  const calls: Array<{ method: string; args: any }> = [];
  const record = (method: string, args: any) => calls.push({ method, args });
  let exists = over.exists ?? false;
  const client = {
    indices: {
      exists: jest.fn(async (args: any) => {
        record('indices.exists', args);
        return { body: exists };
      }),
      create: jest.fn(async (args: any) => {
        record('indices.create', args);
        exists = true;
        return { body: {} };
      }),
      putSettings: jest.fn(async (args: any) => {
        record('indices.putSettings', args);
        return { body: {} };
      }),
      refresh: jest.fn(async (args: any) => {
        record('indices.refresh', args);
        return { body: {} };
      }),
    },
    bulk: jest.fn(async (args: any) => {
      record('bulk', args);
      if (over.bulkThrows) throw new Error('connection reset');
      const items: any[] = [];
      for (let i = 0; i < args.body.length; i++) {
        const action = args.body[i];
        if (action.index) {
          const id = action.index._id;
          i++; // the document follows
          if (over.refuse?.includes(id)) {
            items.push({
              index: {
                _id: id,
                error: {
                  type: 'strict_dynamic_mapping_exception',
                  reason: 'mapping set to strict',
                },
              },
            });
          } else {
            stored.add(id);
            items.push({ index: { _id: id, result: 'created' } });
          }
        } else if (action.delete) {
          const id = action.delete._id;
          const had = stored.delete(id);
          items.push({
            delete: { _id: id, result: had ? 'deleted' : 'not_found' },
          });
        }
      }
      return { body: { errors: items.some((i) => i.index?.error), items } };
    }),
    search: jest.fn(async (args: any) => {
      record('search', args);
      const after = args.body.search_after?.[0];
      const ids = [...stored].sort().filter((id) => !after || id > after);
      const page = ids.slice(0, args.body.size);
      return {
        body: { hits: { hits: page.map((id) => ({ _id: id, sort: [id] })) } },
      };
    }),
    count: jest.fn(async (args: any) => {
      record('count', args);
      return { body: { count: stored.size } };
    }),
  };
  return { client, calls, stored };
}

const indexesTouched = (calls: Array<{ method: string; args: any }>) => {
  const names = new Set<string>();
  for (const { method, args } of calls) {
    if (args?.index) names.add(args.index);
    if (method === 'bulk')
      for (const action of args.body) {
        const target = action.index?._index ?? action.delete?._index;
        if (target) names.add(target);
      }
  }
  return [...names];
};

describe('writableIndex', () => {
  it('allows canonical_parts_v4 and nothing else', () => {
    expect(writableIndex()).toBe('canonical_parts_v4');
    for (const name of [
      'canonical_parts',
      'canonical_parts_v3',
      'parts_search',
      'canonical_parts_v5',
      '',
    ])
      expect(() => writableIndex(name)).toThrow(/Refusing to write/);
  });
});

describe('runStorefrontRebuild', () => {
  it('does not call OpenSearch on a dry run, and only reads the database', async () => {
    const { db, calls: dbCalls } = makeDb([partRow('1'), partRow('2')]);
    const { client, calls } = makeClient();

    const stats = await runStorefrontRebuild(
      { db, client: client as any },
      { dryRun: true, samples: 1 },
    );

    expect(calls).toEqual([]);
    expect(stats.dryRun).toBe(true);
    expect(stats.indexed).toBe(2);
    expect(stats.documentsInIndex).toBeNull();
    expect(stats.coverage.searchNumbers).toBe(2);
    expect(stats.coverage.fitmentsListed).toBe(2);
    expect(stats.coverage.fitmentsConfirmed).toBe(0);
    expect(stats.coverage.vehicleModelYears).toBe(2);
    expect(stats.offers.byCurrency).toEqual({ USD: 2 });
    expect(stats.partTypeKeys).toEqual({ 'Brake Pad': 2 });
    expect(stats.fitmentRows).toEqual({
      total: 2,
      inVehicleFilter: 2,
      bySourceAndLevel: { 'EBAY_MVL B': 2 },
    });
    expect(new Set(dbCalls)).toEqual(
      new Set([
        'sellerOffer',
        'vehicleModel',
        'canonicalPart',
        'vehicleConfiguration',
      ]),
    );
    // the report sample carries nothing that identifies a seller
    const sample = JSON.stringify(stats.samples[0]);
    expect(sample).not.toContain('seller-1');
    expect(sample).not.toContain('Acme Parts');
    expect(sample).not.toContain('"SAL"'); // the feed tag
    expect(sample).not.toContain('sourceTag');
  });

  it('runs a dry run with no client at all', async () => {
    const { db } = makeDb([partRow('1')]);
    const stats = await runStorefrontRebuild({ db }, { dryRun: true });
    expect(stats.indexed).toBe(1);
  });

  it('needs a client for a real run', async () => {
    const { db } = makeDb([partRow('1')]);
    await expect(runStorefrontRebuild({ db }, {})).rejects.toThrow(
      /client is required/,
    );
  });

  it('creates the index with the strict mapping, writes v4 only, and restores refresh', async () => {
    const { db } = makeDb([partRow('1'), partRow('2'), partRow('3')]);
    const { client, calls, stored } = makeClient();

    const stats = await runStorefrontRebuild(
      { db, client: client as any },
      { batch: 2, workers: 2 },
    );

    expect(indexesTouched(calls)).toEqual([STOREFRONT_INDEX]);
    const created = calls.find((call) => call.method === 'indices.create')!;
    expect(created.args.body.mappings.dynamic).toBe('strict');
    const settings = calls
      .filter((call) => call.method === 'indices.putSettings')
      .map((call) => call.args.body['index.refresh_interval']);
    expect(settings).toEqual(['-1', '1s']);
    expect([...stored].sort()).toEqual(['1', '2', '3']);
    expect(stats.indexed).toBe(3);
    expect(stats.failed).toBe(0);
    expect(stats.documentsInIndex).toBe(3);
  });

  it('does not recreate an index that exists', async () => {
    const { db } = makeDb([partRow('1')]);
    const { client } = makeClient({ exists: true });
    await runStorefrontRebuild({ db, client: client as any }, {});
    expect(client.indices.create).not.toHaveBeenCalled();
  });

  it('sweeps out documents for parts that are no longer eligible', async () => {
    const { db } = makeDb([partRow('1'), partRow('2')]);
    const { client, stored } = makeClient({
      exists: true,
      existing: ['1', 'gone-a', 'gone-b'],
    });

    const stats = await runStorefrontRebuild({ db, client: client as any }, {});

    expect([...stored].sort()).toEqual(['1', '2']);
    expect(stats.swept).toBe(2);
    expect(stats.documentsInIndex).toBe(2);
  });

  it('does not sweep a limited run, which would remove everything past the limit', async () => {
    const { db } = makeDb([partRow('1'), partRow('2'), partRow('3')]);
    const { client, stored } = makeClient({
      exists: true,
      existing: ['1', '2', '3', 'old'],
    });

    const stats = await runStorefrontRebuild(
      { db, client: client as any },
      { limit: 1 },
    );

    expect(stats.candidates).toBe(1);
    expect(client.search).not.toHaveBeenCalled();
    expect([...stored].sort()).toEqual(['1', '2', '3', 'old']);
  });

  it('removes a part that stopped being visible, and leaves out one hidden from the catalogue', async () => {
    const { db } = makeDb([
      partRow('1'),
      partRow('2', { offers: [] }),
      partRow('3', { itemSpecifics: { _hiddenFromCatalog: true } }),
    ]);
    const { client, stored } = makeClient({
      exists: true,
      existing: ['1', '2', '3'],
    });

    const stats = await runStorefrontRebuild({ db, client: client as any }, {});

    expect([...stored]).toEqual(['1']);
    expect(stats.indexed).toBe(1);
    expect(stats.notVisible).toBe(2);
  });

  describe('catch-up', () => {
    it('refuses to run against a missing index, and does not create it', async () => {
      const { db } = makeDb([partRow('1')], { changed: { parts: ['1'] } });
      const { client } = makeClient({ exists: false });

      await expect(
        runStorefrontRebuild(
          { db, client: client as any },
          { since: new Date('2026-12-12T00:00:00Z') },
        ),
      ).rejects.toThrow(/run the full build/);
      expect(client.indices.create).not.toHaveBeenCalled();
      expect(client.bulk).not.toHaveBeenCalled();
    });

    it('rewrites changed parts, removes the ones that went away, and does not sweep', async () => {
      const { db } = makeDb([partRow('1'), partRow('2', { offers: [] })], {
        changed: {
          parts: ['1'],
          offers: ['2'],
          fitments: ['1'],
          numbers: ['deleted-part'],
        },
      });
      const { client, calls, stored } = makeClient({
        exists: true,
        existing: ['1', '2', 'deleted-part', 'untouched'],
      });

      const stats = await runStorefrontRebuild(
        { db, client: client as any },
        { since: new Date('2026-12-12T00:00:00Z') },
      );

      expect(stats.mode).toBe('catch-up');
      expect(stats.candidates).toBe(3);
      expect(stats.indexed).toBe(1);
      expect(stats.notVisible).toBe(1);
      expect(stats.missing).toBe(1);
      expect(stats.removed).toBe(2);
      expect([...stored].sort()).toEqual(['1', 'untouched']);
      expect(client.search).not.toHaveBeenCalled();
      // refresh is not switched off for a catch-up, only restored
      expect(
        calls
          .filter((call) => call.method === 'indices.putSettings')
          .map((call) => call.args.body['index.refresh_interval']),
      ).toEqual(['1s']);
    });
  });

  describe('failures', () => {
    it('counts documents OpenSearch refuses and skips the sweep', async () => {
      const { db } = makeDb([partRow('1'), partRow('2')]);
      const { client, stored } = makeClient({
        exists: true,
        existing: ['stale'],
        refuse: ['2'],
      });

      const stats = await runStorefrontRebuild(
        { db, client: client as any },
        {},
      );

      expect(stats.indexed).toBe(1);
      expect(stats.failed).toBe(1);
      expect(stats.errors[0]).toMatch(/^2: strict_dynamic_mapping_exception/);
      expect(client.search).not.toHaveBeenCalled();
      expect(stored.has('stale')).toBe(true);
    });

    it('turns refresh back on when a batch throws', async () => {
      const { db } = makeDb([partRow('1')]);
      const { client, calls } = makeClient({ exists: true, bulkThrows: true });

      await expect(
        runStorefrontRebuild({ db, client: client as any }, {}),
      ).rejects.toThrow('connection reset');
      expect(
        calls
          .filter((call) => call.method === 'indices.putSettings')
          .map((call) => call.args.body['index.refresh_interval']),
      ).toEqual(['-1', '1s']);
    });
  });

  it('describes the result in plain lines', async () => {
    const { db } = makeDb([partRow('1')]);
    const stats = await runStorefrontRebuild({ db }, { dryRun: true });
    const text = describeRebuild(stats).join('\n');
    expect(text).toContain('dry run (nothing written)');
    expect(text).toContain('documents built       1');
    expect(text).toContain('fitmentsConfirmed');
  });
});

describe('maskForReport', () => {
  it('removes seller ids, seller names, feed tags and listing links', () => {
    const masked = maskForReport({
      id: 'p',
      title: 'A part',
      sourceTags: ['BLK'],
      listingUrl: 'https://example.test/listing',
      ebayItemId: '123',
      offers: [
        { id: 'o', price: 1, sellerId: 's', sellerName: 'S', sourceTag: 'BLK' },
      ],
    });
    expect(JSON.parse(JSON.stringify(masked))).toEqual({
      id: 'p',
      title: 'A part',
      offers: [{ id: 'o', price: 1 }],
    });
  });
});

describe('storefront part loader', () => {
  it('reads each vehicle configuration once and remembers unknown ones', async () => {
    const { db, calls } = makeDb([]);
    const names = new VehicleNames(db);

    await names.ensureConfigurations(['cfg-1', 'cfg-1', 'cfg-missing']);
    await names.ensureConfigurations(['cfg-1', 'cfg-missing']);

    expect(
      calls.filter((name) => name === 'vehicleConfiguration'),
    ).toHaveLength(1);
    expect(names.configuration('cfg-1')).toEqual({
      make: 'Toyota',
      model: 'Camry',
      startYear: 2018,
      endYear: 2019,
    });
    expect(names.configuration('cfg-missing')).toBeNull();
  });

  it('knows a model under the make’s canonical name', async () => {
    const { db } = makeDb([]);
    const names = new VehicleNames(db);
    expect(names.knownModel('toyota', 'camry')).toBe(false); // not loaded yet
    await names.loadModels();
    expect(names.modelCount).toBe(2);
    expect(names.knownModel('toyota', 'camry')).toBe(true);
    // the tables say "Mercedes"; the search reads "Mercedes-Benz"
    expect(names.knownModel('mercedesbenz', 'sclass')).toBe(true);
    expect(names.knownModel('toyota', 'sclass')).toBe(false);
  });

  it('hands the builder fitment rows with vehicle names and offers with seller status', async () => {
    const { db } = makeDb([partRow('1')]);
    const names = new VehicleNames(db);
    const [part] = await loadStorefrontParts(db, ['1', 'nope'], names);

    expect(part.fitments).toEqual([
      {
        vehicleConfigId: 'cfg-1',
        evidenceLevel: 'B',
        confidence: 0.9,
        source: 'EBAY_MVL',
        make: 'Toyota',
        model: 'Camry',
        startYear: 2018,
        endYear: 2019,
      },
    ]);
    expect(part.compatibility).toEqual([]);
    expect(part.offers[0]).toMatchObject({
      sellerName: 'Acme Parts',
      sellerOnboardingStatus: 'ACTIVE',
    });
    expect(await loadStorefrontParts(db, [], names)).toEqual([]);
  });

  it('lists eligible and changed part ids without duplicates', async () => {
    const { db } = makeDb([], {
      eligible: ['b', 'a'],
      changed: {
        parts: ['x'],
        offers: ['y', 'x'],
        fitments: ['z'],
        numbers: [],
      },
    });
    expect(await eligiblePartIds(db)).toEqual(['a', 'b']);
    expect(await changedPartIds(db, new Date())).toEqual(['x', 'y', 'z']);
  });
});
