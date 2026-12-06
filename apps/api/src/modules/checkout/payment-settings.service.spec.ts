import { BadRequestException } from '@nestjs/common';
import { PaymentSettingsService } from './payment-settings.service';

describe('PaymentSettingsService', () => {
  function build(rows: unknown[] | Error = []) {
    const prisma = {
      $queryRaw: jest.fn(() =>
        rows instanceof Error ? Promise.reject(rows) : Promise.resolve(rows),
      ),
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    return { service: new PaymentSettingsService(prisma as any), prisma };
  }

  it('keeps cash on delivery off until staff save a setting', async () => {
    const { service } = build([]);
    await expect(service.getCodSettings()).resolves.toMatchObject({
      enabled: false,
      updatedAt: null,
    });
  });

  it('reads the saved switch and cap', async () => {
    const updatedAt = new Date('2026-12-06T12:00:00Z');
    const { service } = build([
      {
        value: { enabled: true, maxOrderAed: 3000 },
        updatedAt,
        updatedBy: 'admin-1',
      },
    ]);
    await expect(service.getCodSettings()).resolves.toEqual({
      enabled: true,
      maxOrderAed: 3000,
      updatedAt: updatedAt.toISOString(),
      updatedBy: 'admin-1',
    });
  });

  it('treats an unreadable setting as off', async () => {
    const { service } = build(new Error('relation does not exist'));
    await expect(service.getCodSettings()).resolves.toMatchObject({
      enabled: false,
    });
  });

  it('saves the switch and re-reads it', async () => {
    const { service, prisma } = build([]);
    await service.getCodSettings();
    prisma.$queryRaw.mockResolvedValueOnce([
      {
        value: { enabled: true, maxOrderAed: 2000 },
        updatedAt: new Date(),
        updatedBy: 'admin-1',
      },
    ] as any);

    const saved = await service.setCodSettings(
      { enabled: true, maxOrderAed: 2000 },
      'admin-1',
    );

    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(saved).toMatchObject({ enabled: true, maxOrderAed: 2000 });
  });

  it('rejects an order cap outside AED 1 to 100,000', async () => {
    const { service, prisma } = build([]);
    await expect(
      service.setCodSettings({ enabled: true, maxOrderAed: 0 }, 'admin-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.setCodSettings(
        { enabled: true, maxOrderAed: 250_000 },
        'admin-1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });
});
