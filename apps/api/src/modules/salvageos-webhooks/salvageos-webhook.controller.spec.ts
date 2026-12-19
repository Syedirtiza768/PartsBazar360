import { createHmac } from 'node:crypto';
import {
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { SalvageOsWebhookController } from './salvageos-webhook.controller';
import { SalvageOsWebhookService } from './salvageos-webhook.service';

const SECRET = 'webhook-secret';

function signedRequest(
  bodyObj: object,
  timestamp = String(Math.floor(Date.now() / 1000)),
) {
  const rawBody = Buffer.from(JSON.stringify(bodyObj));
  const signature =
    'sha256=' +
    createHmac('sha256', SECRET)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest('hex');
  return { rawBody, timestamp, signature };
}

describe('SalvageOsWebhookController', () => {
  const eventBody = {
    id: 'evt_100',
    type: 'order.shipped',
    createdAt: '2026-12-20T09:00:05Z',
    data: { orderId: 'PB-1', status: 'shipped' },
  };
  let store: jest.Mock;
  let controller: SalvageOsWebhookController;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.SALVAGEOS_WEBHOOKS_ENABLED = 'true';
    process.env.SALVAGEOS_WEBHOOK_SECRET = SECRET;
    store = jest.fn().mockResolvedValue('stored');
    controller = new SalvageOsWebhookController({
      store,
    } as unknown as SalvageOsWebhookService);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  function call(
    req: { rawBody?: Buffer },
    headers: {
      eventId?: string;
      eventType?: string;
      timestamp?: string;
      signature?: string;
    },
  ) {
    return controller.receive(
      req,
      headers.eventId,
      headers.eventType,
      headers.timestamp,
      headers.signature,
    );
  }

  it('is refused with 503 while the flag is off', async () => {
    process.env.SALVAGEOS_WEBHOOKS_ENABLED = 'false';
    const s = signedRequest(eventBody);
    await expect(
      call(
        { rawBody: s.rawBody },
        {
          eventId: 'evt_100',
          eventType: 'order.shipped',
          timestamp: s.timestamp,
          signature: s.signature,
        },
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(store).not.toHaveBeenCalled();
  });

  it('is refused with 503 when no secret is configured', async () => {
    delete process.env.SALVAGEOS_WEBHOOK_SECRET;
    const s = signedRequest(eventBody);
    await expect(
      call(
        { rawBody: s.rawBody },
        {
          eventId: 'evt_100',
          eventType: 'order.shipped',
          timestamp: s.timestamp,
          signature: s.signature,
        },
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects a bad signature with 401 and stores nothing', async () => {
    const s = signedRequest(eventBody);
    await expect(
      call(
        { rawBody: s.rawBody },
        {
          eventId: 'evt_100',
          eventType: 'order.shipped',
          timestamp: s.timestamp,
          signature: 'sha256=' + '0'.repeat(64),
        },
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(store).not.toHaveBeenCalled();
  });

  it('rejects a stale timestamp with 401', async () => {
    const old = String(Math.floor(Date.now() / 1000) - 3600);
    const s = signedRequest(eventBody, old);
    await expect(
      call(
        { rawBody: s.rawBody },
        {
          eventId: 'evt_100',
          eventType: 'order.shipped',
          timestamp: old,
          signature: s.signature,
        },
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('stores a signed event and returns received', async () => {
    const s = signedRequest(eventBody);
    const result = await call(
      { rawBody: s.rawBody },
      {
        eventId: 'evt_100',
        eventType: 'order.shipped',
        timestamp: s.timestamp,
        signature: s.signature,
      },
    );
    expect(result).toEqual({ received: true, duplicate: false });
    expect(store).toHaveBeenCalledWith({
      eventId: 'evt_100',
      eventType: 'order.shipped',
      payload: eventBody,
    });
  });

  it('reports a redelivered event as a duplicate, still 200', async () => {
    store.mockResolvedValue('duplicate');
    const s = signedRequest(eventBody);
    const result = await call(
      { rawBody: s.rawBody },
      {
        eventId: 'evt_100',
        eventType: 'order.shipped',
        timestamp: s.timestamp,
        signature: s.signature,
      },
    );
    expect(result).toEqual({ received: true, duplicate: true });
  });

  it('rejects a body whose type does not match X-Event-Type', async () => {
    const s = signedRequest(eventBody);
    await expect(
      call(
        { rawBody: s.rawBody },
        {
          eventId: 'evt_100',
          eventType: 'order.delivered',
          timestamp: s.timestamp,
          signature: s.signature,
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(store).not.toHaveBeenCalled();
  });

  it('rejects missing event headers with 400', async () => {
    const s = signedRequest(eventBody);
    await expect(
      call(
        { rawBody: s.rawBody },
        {
          eventType: 'order.shipped',
          timestamp: s.timestamp,
          signature: s.signature,
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
