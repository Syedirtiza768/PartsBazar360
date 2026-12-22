import { BadRequestException, ConflictException } from '@nestjs/common';
import { InventoryController } from './inventory.controller';
import { assertSellerStatusChange } from './seller-offer-status';

describe('assertSellerStatusChange', () => {
  it('lets a seller pause an active offer', () => {
    expect(() => assertSellerStatusChange('ACTIVE', 'PAUSED')).not.toThrow();
  });

  it.each(['ACTIVE', 'INACTIVE', 'ENDED', 'DRAFT', 'banana'])(
    'refuses a seller setting an offer to %s',
    (requested) => {
      expect(() => assertSellerStatusChange('ACTIVE', requested)).toThrow(
        BadRequestException,
      );
    },
  );

  it.each([
    'PAUSED',
    'INACTIVE',
    'ENDED',
    'OUT_OF_STOCK',
    'NEEDS_REVIEW',
    'DRAFT',
  ])('refuses any change to an offer that is %s', (current) => {
    expect(() => assertSellerStatusChange(current, 'PAUSED')).toThrow(
      ConflictException,
    );
  });
});

/**
 * The PATCH route with a status. The stand-in database holds the offer in the state
 * given; a status change that gets past the check would reach sellerOffer.update.
 */
function buildController(status: string) {
  const prisma = {
    sellerOffer: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'offer-1',
        canonicalPartId: 'part-1',
        status,
      }),
      update: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue({ id: 'offer-1' }),
    },
    canonicalPart: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const searchOutbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
  const buyerCache = { revalidatePart: jest.fn() };
  const controller = new InventoryController(
    prisma as never,
    {} as never,
    buyerCache as never,
    {} as never,
    searchOutbox as never,
    {} as never,
  );
  return { controller, prisma };
}

describe('InventoryController.updateOffer status', () => {
  it('a seller can pause an active offer', async () => {
    const { controller, prisma } = buildController('ACTIVE');

    await controller.updateOffer('offer-1', 'seller-1', { status: 'PAUSED' });

    expect(prisma.sellerOffer.update).toHaveBeenCalledWith({
      where: { id: 'offer-1' },
      data: { status: 'PAUSED' },
    });
  });

  it('a seller cannot reactivate an offer that an admin paused or took down', async () => {
    for (const status of ['PAUSED', 'INACTIVE']) {
      const { controller, prisma } = buildController(status);

      await expect(
        controller.updateOffer('offer-1', 'seller-1', { status: 'ACTIVE' }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.sellerOffer.update).not.toHaveBeenCalled();
    }
  });
});
