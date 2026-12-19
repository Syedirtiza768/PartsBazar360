import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { verifySalvageOsSignature } from './salvageos-signature';
import { SalvageOsWebhookService } from './salvageos-webhook.service';

/**
 * Receives SalvageOS events (order status, inventory updates).
 * Off unless SALVAGEOS_WEBHOOKS_ENABLED=true and SALVAGEOS_WEBHOOK_SECRET is set.
 */
@Controller('webhooks/salvageos')
export class SalvageOsWebhookController {
  constructor(private readonly events: SalvageOsWebhookService) {}

  @Post()
  @HttpCode(200)
  async receive(
    @Req() req: { rawBody?: Buffer },
    @Headers('x-event-id') eventId: string | undefined,
    @Headers('x-event-type') eventType: string | undefined,
    @Headers('x-timestamp') timestamp: string | undefined,
    @Headers('x-signature') signature: string | undefined,
  ) {
    if (process.env.SALVAGEOS_WEBHOOKS_ENABLED !== 'true') {
      throw new ServiceUnavailableException(
        'SalvageOS webhooks are not enabled',
      );
    }
    const secret = process.env.SALVAGEOS_WEBHOOK_SECRET?.trim();
    if (!secret) {
      throw new ServiceUnavailableException(
        'SalvageOS webhook secret is not configured',
      );
    }

    const rawBody = req.rawBody;
    if (!rawBody) {
      throw new BadRequestException('Raw body unavailable for verification');
    }

    const check = verifySalvageOsSignature({
      secret,
      timestamp,
      signature,
      rawBody,
      nowSeconds: Math.floor(Date.now() / 1000),
    });
    if (!check.ok) {
      throw new UnauthorizedException(
        `Invalid SalvageOS signature (${check.reason})`,
      );
    }

    if (!eventId || !eventType) {
      throw new BadRequestException('X-Event-Id and X-Event-Type are required');
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException('Body is not valid JSON');
    }
    if (
      !body ||
      typeof body !== 'object' ||
      (body as { type?: unknown }).type !== eventType
    ) {
      throw new BadRequestException('Body type does not match X-Event-Type');
    }

    const result = await this.events.store({
      eventId,
      eventType,
      payload: body as object,
    });
    return { received: true, duplicate: result === 'duplicate' };
  }
}
