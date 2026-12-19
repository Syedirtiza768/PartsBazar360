import { createHmac, timingSafeEqual } from 'node:crypto';

/** SalvageOS allows at most 5 minutes between its timestamp and our clock. */
export const SALVAGEOS_MAX_SKEW_SECONDS = 300;

export type SalvageOsSignatureResult =
  | { ok: true }
  | { ok: false; reason: 'missing' | 'stale' | 'mismatch' };

/**
 * Checks SalvageOS's signature: `X-Signature: sha256=<hex>` over
 * `X-Timestamp + "." + rawBody`, using the shared secret.
 * The raw body must be the bytes as received, not re-serialised JSON.
 */
export function verifySalvageOsSignature(input: {
  secret: string;
  timestamp: string | undefined;
  signature: string | undefined;
  rawBody: Buffer;
  nowSeconds: number;
  maxSkewSeconds?: number;
}): SalvageOsSignatureResult {
  const { secret, timestamp, signature, rawBody, nowSeconds } = input;
  const maxSkew = input.maxSkewSeconds ?? SALVAGEOS_MAX_SKEW_SECONDS;

  if (!timestamp || !/^\d+$/.test(timestamp) || !signature) {
    return { ok: false, reason: 'missing' };
  }
  if (Math.abs(nowSeconds - Number(timestamp)) > maxSkew) {
    return { ok: false, reason: 'stale' };
  }

  const provided = signature.startsWith('sha256=')
    ? signature.slice('sha256='.length)
    : '';
  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest('hex');

  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { ok: false, reason: 'mismatch' };
  }
  return { ok: true };
}
