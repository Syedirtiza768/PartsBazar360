import { VehicleService } from './vehicle.service';

const CAMRY_CONFIG = {
  id: 'cfg-camry',
  trim: 'XSE Sedan 4-Door',
  engine: '2.5L',
  transmission: null,
  generation: {
    id: 'gen-2018',
    name: '2018',
    startYear: 2018,
    endYear: 2018,
    model: {
      id: 'mo-camry',
      name: 'Camry',
      make: { id: 'mk-toyota', name: 'Toyota' },
    },
  },
};

function prismaStub() {
  return {
    vehicleConfiguration: {
      findMany: jest.fn(async ({ where }: any) => {
        // Catalogue lookup: by id list. Table fallback: by generation.
        if (where?.id?.in)
          return [CAMRY_CONFIG].filter((c) => where.id.in.includes(c.id));
        return [
          { id: 'cfg-table', trim: null, engine: '2.0L', transmission: null },
        ];
      }),
    },
    vehicleMake: {
      findMany: jest.fn(async () => [
        { id: 'mk-toyota', name: 'Toyota' },
        { id: 'mk-empty', name: 'TOYOTA' },
      ]),
    },
    vehicleModel: {
      findMany: jest.fn(async () => [{ id: 'mo-table', name: 'Table Model' }]),
    },
    vehicleGeneration: {
      findMany: jest.fn(async () => [
        { id: 'gen-a', name: '2015-2017', startYear: 2015, endYear: 2017 },
        { id: 'gen-b', name: 'Undated', startYear: null, endYear: null },
      ]),
    },
  };
}

function openSearchStub(counts: Map<string, number> | Error) {
  return {
    vehicleConfigPartCounts: jest.fn(async () => {
      if (counts instanceof Error) throw counts;
      return counts;
    }),
  };
}

function build(counts: Map<string, number> | Error | null) {
  const prisma = prismaStub();
  const openSearch = counts === null ? undefined : openSearchStub(counts);
  const service = new VehicleService(prisma as any, openSearch as any);
  // The failure path logs a warning by design; keep test output quiet.
  jest.spyOn((service as any).logger, 'warn').mockImplementation(() => {});
  jest.spyOn((service as any).logger, 'log').mockImplementation(() => {});
  return { service, prisma, openSearch };
}

describe('VehicleService picker catalogue', () => {
  it('serves makes, models, years and configurations from the index catalogue', async () => {
    const { service, prisma } = build(new Map([['cfg-camry', 58]]));

    expect(await service.getMakes()).toEqual([
      { id: 'mk-toyota', name: 'Toyota' },
    ]);
    expect(await service.getModelsByMake('mk-toyota')).toEqual([
      { id: 'mo-camry', name: 'Camry' },
    ]);
    expect(await service.getYearsByModel('mo-camry')).toEqual([
      { value: '2018', label: '2018' },
    ]);
    expect(await service.getConfigurationsByModelYear('mo-camry', '2018')).toEqual([
      {
        id: 'cfg-camry',
        trim: 'XSE Sedan 4-Door',
        engine: '2.5L',
        transmission: null,
        generationId: 'gen-2018',
        generationName: '2018',
        startYear: 2018,
        endYear: 2018,
        partCount: 58,
      },
    ]);
    // The raw make table, with its empty duplicate, is never read.
    expect(prisma.vehicleMake.findMany).not.toHaveBeenCalled();
    expect(prisma.vehicleModel.findMany).not.toHaveBeenCalled();
  });

  it('builds the catalogue once and reuses it', async () => {
    const { service, openSearch } = build(new Map([['cfg-camry', 58]]));
    await Promise.all([service.getMakes(), service.getMakes()]);
    await service.getModelsByMake('mk-toyota');
    expect(openSearch!.vehicleConfigPartCounts).toHaveBeenCalledTimes(1);
  });

  it('serves the stale catalogue while a refresh runs', async () => {
    const { service, openSearch } = build(new Map([['cfg-camry', 58]]));
    await service.getMakes();
    (service as any).catalogExpires = 0; // expired
    const makes = await service.getMakes();
    expect(makes).toEqual([{ id: 'mk-toyota', name: 'Toyota' }]);
    await (service as any).catalogBuilding;
    expect(openSearch!.vehicleConfigPartCounts).toHaveBeenCalledTimes(2);
  });

  it('falls back to the vehicle tables when the index cannot be read', async () => {
    const { service, prisma, openSearch } = build(new Error('index down'));

    expect(await service.getMakes()).toEqual([
      { id: 'mk-toyota', name: 'Toyota' },
      { id: 'mk-empty', name: 'TOYOTA' },
    ]);
    expect(await service.getModelsByMake('mk-toyota')).toEqual([
      { id: 'mo-table', name: 'Table Model' },
    ]);
    expect(prisma.vehicleMake.findMany).toHaveBeenCalledTimes(1);
    // A failed build is not retried on every request.
    expect(openSearch!.vehicleConfigPartCounts).toHaveBeenCalledTimes(1);
  });

  it('falls back when the index lists no configurations', async () => {
    const { service, prisma } = build(new Map());
    await service.getMakes();
    expect(prisma.vehicleMake.findMany).toHaveBeenCalledTimes(1);
  });

  it('works without a search service at all', async () => {
    const { service } = build(null);
    expect(await service.getMakes()).toHaveLength(2);
  });

  it('derives years and configurations from generation rows in the fallback', async () => {
    const { service } = build(new Error('index down'));

    expect(await service.getYearsByModel('mo-table')).toEqual([
      { value: '2017', label: '2017' },
      { value: '2016', label: '2016' },
      { value: '2015', label: '2015' },
      { value: 'undated', label: 'Year not listed' },
    ]);
    expect(await service.getConfigurationsByModelYear('mo-table', '2016')).toEqual([
      {
        id: 'cfg-table',
        trim: null,
        engine: '2.0L',
        transmission: null,
        generationId: 'gen-a',
        generationName: '2015-2017',
        startYear: 2015,
        endYear: 2017,
        partCount: 0,
      },
    ]);
    const undated = await service.getConfigurationsByModelYear('mo-table', 'undated');
    expect(undated.map((c) => c.generationId)).toEqual(['gen-b']);
    expect(await service.getConfigurationsByModelYear('mo-table', '1999')).toEqual([]);
    expect(await service.getConfigurationsByModelYear('mo-table', 'x')).toEqual([]);
  });

  it('uses the tables for a make the catalogue does not know', async () => {
    const { service, prisma } = build(new Map([['cfg-camry', 58]]));
    expect(await service.getModelsByMake('mk-unknown')).toEqual([
      { id: 'mo-table', name: 'Table Model' },
    ]);
    expect(prisma.vehicleModel.findMany).toHaveBeenCalledTimes(1);
  });
});
