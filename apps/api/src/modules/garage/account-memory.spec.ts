import { NotFoundException } from '@nestjs/common';
import { GarageService } from './garage.service';
import { SavedPartsService } from './saved-parts.service';

const PART_A = '11111111-1111-4111-8111-111111111111';
const PART_B = '22222222-2222-4222-8222-222222222222';

/** An in-memory stand-in for the two tables these services write. */
function fakePrisma() {
  const vehicles: any[] = [];
  const saved: any[] = [];
  const parts = new Set([PART_A, PART_B]);
  let clock = 0;
  const tick = () => new Date(Date.UTC(2026, 11, 25, 0, 0, clock++));
  return {
    vehicles,
    saved,
    vehicleConfiguration: {
      findUnique: async ({ where }: any) =>
        where.id === 'config-1' || where.id === 'config-2' ? { id: where.id } : null,
    },
    userVehicle: {
      findMany: async ({ where }: any) => vehicles.filter((v) => v.userId === where.userId),
      findFirst: async ({ where }: any) =>
        vehicles.find((v) => v.userId === where.userId && v.vehicleConfigId === where.vehicleConfigId) ?? null,
      findUnique: async ({ where }: any) => vehicles.find((v) => v.id === where.id) ?? null,
      findUniqueOrThrow: async ({ where }: any) => vehicles.find((v) => v.id === where.id),
      create: async ({ data }: any) => {
        const row = { id: `uv-${vehicles.length + 1}`, createdAt: tick(), ...data };
        vehicles.push(row);
        return row;
      },
      update: async ({ where, data }: any) => Object.assign(vehicles.find((v) => v.id === where.id), data),
      delete: async ({ where }: any) => vehicles.splice(vehicles.findIndex((v) => v.id === where.id), 1)[0],
    },
    canonicalPart: {
      findUnique: async ({ where }: any) => (parts.has(where.id) ? { id: where.id } : null),
      findMany: async ({ where }: any) => where.id.in.filter((id: string) => parts.has(id)).map((id: string) => ({ id })),
    },
    savedPart: {
      findMany: async ({ where }: any) =>
        saved.filter((s) => s.userId === where.userId).sort((a, b) => b.createdAt - a.createdAt),
      upsert: async ({ where, create }: any) => {
        const key = where.userId_canonicalPartId;
        const found = saved.find((s) => s.userId === key.userId && s.canonicalPartId === key.canonicalPartId);
        if (!found) saved.push({ ...create, createdAt: tick() });
      },
      deleteMany: async ({ where }: any) => {
        for (let i = saved.length - 1; i >= 0; i--)
          if (saved[i].userId === where.userId && saved[i].canonicalPartId === where.canonicalPartId) saved.splice(i, 1);
      },
      createMany: async ({ data }: any) => {
        for (const row of data)
          if (!saved.some((s) => s.userId === row.userId && s.canonicalPartId === row.canonicalPartId))
            saved.push({ ...row, createdAt: tick() });
      },
    },
  };
}

describe('a buyer account remembers vehicles', () => {
  it('keeps one entry when two devices save the same vehicle', async () => {
    const prisma = fakePrisma();
    const garage = new GarageService(prisma as any);

    const first = await garage.addVehicleToGarage('u1', { vehicleConfigId: 'config-1' });
    const again = await garage.addVehicleToGarage('u1', { vehicleConfigId: 'config-1', nickname: ' Daily ' });

    expect(again.id).toBe(first.id);
    expect(prisma.vehicles).toHaveLength(1);
    expect(prisma.vehicles[0].nickname).toBe('Daily');
    // Another buyer saving the same vehicle gets their own entry.
    await garage.addVehicleToGarage('u2', { vehicleConfigId: 'config-1' });
    expect(prisma.vehicles).toHaveLength(2);
  });

  it('refuses a vehicle that does not exist, and another buyer\'s entry', async () => {
    const prisma = fakePrisma();
    const garage = new GarageService(prisma as any);
    await expect(garage.addVehicleToGarage('u1', { vehicleConfigId: 'nope' })).rejects.toBeInstanceOf(NotFoundException);

    const mine = await garage.addVehicleToGarage('u1', { vehicleConfigId: 'config-2' });
    await expect(garage.renameVehicle('u2', mine.id, 'x')).rejects.toBeInstanceOf(NotFoundException);
    await expect(garage.removeVehicleFromGarage('u2', mine.id)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.vehicles).toHaveLength(1);
  });

  it('renames, and clears the name when it is empty', async () => {
    const prisma = fakePrisma();
    const garage = new GarageService(prisma as any);
    const mine = await garage.addVehicleToGarage('u1', { vehicleConfigId: 'config-1' });
    expect((await garage.renameVehicle('u1', mine.id, 'Weekend car')).nickname).toBe('Weekend car');
    expect((await garage.renameVehicle('u1', mine.id, '  ')).nickname).toBeNull();
  });
});

describe('a buyer account remembers saved parts', () => {
  it('saves once, lists newest first and removes', async () => {
    const prisma = fakePrisma();
    const saved = new SavedPartsService(prisma as any);

    await saved.save('u1', PART_A);
    await saved.save('u1', PART_A);
    const list = await saved.save('u1', PART_B);
    expect(list.map((entry) => entry.partId)).toEqual([PART_B, PART_A]);

    expect((await saved.remove('u1', PART_B)).map((entry) => entry.partId)).toEqual([PART_A]);
    // Removing what is not saved is not an error.
    expect(await saved.remove('u1', PART_B)).toHaveLength(1);
  });

  it('does not save something that is not a part', async () => {
    const saved = new SavedPartsService(fakePrisma() as any);
    await expect(saved.save('u1', 'not-an-id')).rejects.toBeInstanceOf(NotFoundException);
    await expect(saved.save('u1', '33333333-3333-4333-8333-333333333333')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('merges a device list without duplicates, skipping what is not a part', async () => {
    const prisma = fakePrisma();
    const saved = new SavedPartsService(prisma as any);
    await saved.save('u1', PART_A);

    const merged = await saved.merge('u1', [PART_A, PART_B, PART_B, 'junk', 42, '33333333-3333-4333-8333-333333333333']);
    expect(merged.map((entry) => entry.partId).sort()).toEqual([PART_A, PART_B]);
    // The same list again changes nothing; a malformed body is an empty list.
    expect(await saved.merge('u1', [PART_A, PART_B])).toHaveLength(2);
    expect(await saved.merge('u1', 'oops')).toHaveLength(2);
    // One buyer's list is not another's.
    expect(await saved.list('u2')).toEqual([]);
  });
});
