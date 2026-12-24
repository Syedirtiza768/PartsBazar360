import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';

/** The vehicle a saved entry points to, with the names a buyer reads. */
const VEHICLE_NAMES = {
  vehicleConfig: {
    include: {
      generation: { include: { model: { include: { make: true } } } },
    },
  },
} as const;

const clean = (value: unknown, max: number): string | null => {
  const text = typeof value === 'string' ? value.trim().slice(0, max) : '';
  return text || null;
};

@Injectable()
export class GarageService {
  constructor(private prisma: PrismaService) {}

  async getMyGarage(userId: string) {
    return this.prisma.userVehicle.findMany({
      where: { userId },
      include: VEHICLE_NAMES,
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Save a vehicle to the buyer's account.
   *
   * Saving the same vehicle twice returns the entry that exists: the
   * storefront uploads a device's vehicles at every sign-in, and two phones
   * with the same car must not leave two entries.
   */
  async addVehicleToGarage(
    userId: string,
    data: { vehicleConfigId: string; nickname?: string; vin?: string },
  ) {
    const config = await this.prisma.vehicleConfiguration.findUnique({
      where: { id: data.vehicleConfigId },
    });

    if (!config) {
      throw new NotFoundException(
        `Vehicle Configuration ${data.vehicleConfigId} not found`,
      );
    }

    const nickname = clean(data.nickname, 60);
    const vin = clean(data.vin, 17);
    const existing = await this.prisma.userVehicle.findFirst({
      where: { userId, vehicleConfigId: data.vehicleConfigId },
      orderBy: { createdAt: 'asc' },
    });

    if (existing) {
      const changes = {
        ...(nickname && nickname !== existing.nickname ? { nickname } : {}),
        ...(vin && vin !== existing.vin ? { vin } : {}),
      };
      if (!Object.keys(changes).length) {
        return this.prisma.userVehicle.findUniqueOrThrow({
          where: { id: existing.id },
          include: VEHICLE_NAMES,
        });
      }
      return this.prisma.userVehicle.update({
        where: { id: existing.id },
        data: changes,
        include: VEHICLE_NAMES,
      });
    }

    return this.prisma.userVehicle.create({
      data: { userId, vehicleConfigId: data.vehicleConfigId, nickname, vin },
      include: VEHICLE_NAMES,
    });
  }

  /** Rename a saved vehicle. An empty name clears it. */
  async renameVehicle(userId: string, userVehicleId: string, nickname: unknown) {
    await this.ownVehicle(userId, userVehicleId);
    return this.prisma.userVehicle.update({
      where: { id: userVehicleId },
      data: { nickname: clean(nickname, 60) },
      include: VEHICLE_NAMES,
    });
  }

  async removeVehicleFromGarage(userId: string, userVehicleId: string) {
    await this.ownVehicle(userId, userVehicleId);
    return this.prisma.userVehicle.delete({
      where: { id: userVehicleId },
    });
  }

  private async ownVehicle(userId: string, userVehicleId: string) {
    const userVehicle = await this.prisma.userVehicle.findUnique({
      where: { id: userVehicleId },
    });

    if (!userVehicle || userVehicle.userId !== userId) {
      throw new NotFoundException(
        `User Vehicle ${userVehicleId} not found in your garage`,
      );
    }
    return userVehicle;
  }
}
