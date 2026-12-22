import { Logger } from '@nestjs/common';
import {
  BROWSE_REFRESH_JOB_OPTIONS,
  BROWSE_REFRESH_PARTS_JOB,
  queueBrowseRefreshAfterCommit,
  queueBrowseRefreshParts,
} from './browse-refresh-queue.util';

function fakeQueue() {
  return { add: jest.fn().mockResolvedValue({}) };
}

describe('queueBrowseRefreshParts', () => {
  it('queues each part once, in jobs of 500 parts', async () => {
    const queue = fakeQueue();
    const partIds = Array.from({ length: 1200 }, (_, i) => `p${i}`);
    partIds.push('p0');

    await expect(
      queueBrowseRefreshParts(queue as never, partIds),
    ).resolves.toBe(1200);

    const sizes = queue.add.mock.calls.map(
      (call) => (call[1] as { partIds: string[] }).partIds.length,
    );
    expect(sizes).toEqual([500, 500, 200]);
    expect(queue.add).toHaveBeenCalledWith(
      BROWSE_REFRESH_PARTS_JOB,
      expect.any(Object),
      BROWSE_REFRESH_JOB_OPTIONS,
    );
  });
});

describe('queueBrowseRefreshAfterCommit', () => {
  it('queues nothing when no part was touched', async () => {
    const queue = fakeQueue();

    await queueBrowseRefreshAfterCommit(
      queue as never,
      [],
      new Logger('test'),
      'checkout',
    );

    expect(queue.add).not.toHaveBeenCalled();
  });

  it('logs a failure to queue instead of throwing, so the committed write stands', async () => {
    const queue = {
      add: jest.fn().mockRejectedValue(new Error('redis down')),
    };
    const logger = new Logger('test');
    const error = jest
      .spyOn(logger, 'error')
      .mockImplementation(() => undefined);

    await expect(
      queueBrowseRefreshAfterCommit(queue as never, ['p1'], logger, 'checkout'),
    ).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledWith(expect.stringContaining('checkout'));
    error.mockRestore();
  });
});
