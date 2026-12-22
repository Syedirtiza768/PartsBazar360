import { SellerOperationsController } from './sellers.controller';
import {
  BROWSE_REFRESH_JOB_OPTIONS,
  BROWSE_REFRESH_SELLER_JOB,
} from '../search/browse-refresh-queue.util';

/**
 * updateStatus runs on a controller built without its constructor. A suspension must queue
 * the browse rebuild of the seller's parts on every status write, so that a retry after a
 * failed queue call queues it again.
 */
function build(onboardingStatus: string) {
  const seller = {
    id: 's1',
    name: 'Seller One',
    onboardingStatus,
    profile: null,
    pricingAssignments: [],
  };
  const prisma = {
    seller: { findUnique: jest.fn().mockResolvedValue(seller) },
    $transaction: jest.fn((callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        seller: { update: jest.fn().mockResolvedValue({}) },
        sellerProfile: { update: jest.fn().mockResolvedValue({}) },
      }),
    ),
  };
  const queue = { add: jest.fn().mockResolvedValue({}) };
  const emailService = {
    sendSellerOnboardingAdminNotification: jest.fn(),
  };
  const controller = Object.create(
    SellerOperationsController.prototype,
  ) as unknown as Record<string, unknown>;
  Object.assign(controller, { prisma, ingestionQueue: queue, emailService });
  const api = controller as unknown as {
    updateStatus(sellerId: string, body: { status: string }): Promise<unknown>;
  };
  return {
    setStatus: (status: string) => api.updateStatus('s1', { status }),
    queue,
  };
}

describe('SellerOperationsController.updateStatus browse rebuild', () => {
  it('queues the browse rebuild of a seller who is suspended', async () => {
    const { setStatus, queue } = build('ACTIVE');

    await setStatus('SUSPENDED');

    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenCalledWith(
      BROWSE_REFRESH_SELLER_JOB,
      { sellerId: 's1' },
      BROWSE_REFRESH_JOB_OPTIONS,
    );
  });

  it('queues the rebuild again on a retry after the queue call failed, even though the status is unchanged', async () => {
    // The first attempt saved SUSPENDED, then the queue call failed, so the request failed.
    // The retry reads SUSPENDED back, and must still queue the rebuild.
    const { setStatus, queue } = build('SUSPENDED');
    queue.add.mockRejectedValueOnce(new Error('redis down'));

    await expect(setStatus('SUSPENDED')).rejects.toThrow('redis down');
    await expect(setStatus('SUSPENDED')).resolves.toBeDefined();

    expect(queue.add).toHaveBeenCalledTimes(2);
    expect(queue.add).toHaveBeenLastCalledWith(
      BROWSE_REFRESH_SELLER_JOB,
      { sellerId: 's1' },
      BROWSE_REFRESH_JOB_OPTIONS,
    );
  });
});
