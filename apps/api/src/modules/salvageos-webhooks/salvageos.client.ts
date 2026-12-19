import { Injectable } from '@nestjs/common';
import type { SalvageOsOrderPayload } from './salvageos-order.payload';

export type SalvageOsResponse = {
  /** HTTP status, or 0 when the request never got a response. */
  status: number;
  body: unknown;
  retryAfterSeconds?: number;
  networkError?: string;
};

/**
 * Thin HTTP client for SalvageOS's PartsBazar360 API. Reads
 * SALVAGEOS_API_URL (base, including any /api/v1 prefix) and
 * SALVAGEOS_API_KEY. Never throws on HTTP errors: callers decide.
 */
@Injectable()
export class SalvageOsClient {
  get configured(): boolean {
    return Boolean(this.baseUrl && this.apiKey);
  }

  private get baseUrl(): string {
    return (process.env.SALVAGEOS_API_URL || '').trim().replace(/\/$/, '');
  }

  private get apiKey(): string {
    return (process.env.SALVAGEOS_API_KEY || '').trim();
  }

  createOrder(payload: SalvageOsOrderPayload): Promise<SalvageOsResponse> {
    return this.request('POST', '/partsbazar/orders', payload);
  }

  cancelOrder(orderId: string): Promise<SalvageOsResponse> {
    return this.request(
      'POST',
      `/partsbazar/orders/${encodeURIComponent(orderId)}/cancel`,
    );
  }

  getOrder(orderId: string): Promise<SalvageOsResponse> {
    return this.request(
      'GET',
      `/partsbazar/orders/${encodeURIComponent(orderId)}`,
    );
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<SalvageOsResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          'x-api-key': this.apiKey,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const raw = await response.text();
      let parsed: unknown = raw;
      try {
        parsed = raw ? JSON.parse(raw) : null;
      } catch {
        // Keep the raw text.
      }
      const retryAfter = Number(response.headers.get('retry-after'));
      return {
        status: response.status,
        body: parsed,
        retryAfterSeconds:
          Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter
            : undefined,
      };
    } catch (error) {
      return {
        status: 0,
        body: null,
        networkError: (error as Error)?.message ?? String(error),
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
