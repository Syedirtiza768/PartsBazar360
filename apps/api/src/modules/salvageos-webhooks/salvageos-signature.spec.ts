import { createHmac } from 'node:crypto';
import { verifySalvageOsSignature } from './salvageos-signature';

const SECRET = 'test-secret';
const NOW = 1_800_000_000;
const BODY = Buffer.from('{"id":"evt_1","type":"order.shipped","data":{}}');

function sign(timestamp: string, body: Buffer, secret = SECRET) {
  const hex = createHmac('sha256', secret)
    .update(`${timestamp}.`)
    .update(body)
    .digest('hex');
  return `sha256=${hex}`;
}

describe('verifySalvageOsSignature', () => {
  it('accepts a correctly signed, fresh request', () => {
    const ts = String(NOW - 10);
    expect(
      verifySalvageOsSignature({
        secret: SECRET,
        timestamp: ts,
        signature: sign(ts, BODY),
        rawBody: BODY,
        nowSeconds: NOW,
      }),
    ).toEqual({ ok: true });
  });

  it('rejects a body that was changed after signing', () => {
    const ts = String(NOW);
    const tampered = Buffer.from(
      '{"id":"evt_1","type":"order.shipped","data":{"x":1}}',
    );
    expect(
      verifySalvageOsSignature({
        secret: SECRET,
        timestamp: ts,
        signature: sign(ts, BODY),
        rawBody: tampered,
        nowSeconds: NOW,
      }),
    ).toEqual({ ok: false, reason: 'mismatch' });
  });

  it('rejects a signature made with a different secret', () => {
    const ts = String(NOW);
    expect(
      verifySalvageOsSignature({
        secret: SECRET,
        timestamp: ts,
        signature: sign(ts, BODY, 'other-secret'),
        rawBody: BODY,
        nowSeconds: NOW,
      }),
    ).toEqual({ ok: false, reason: 'mismatch' });
  });

  it('rejects a timestamp more than 5 minutes old', () => {
    const ts = String(NOW - 301);
    expect(
      verifySalvageOsSignature({
        secret: SECRET,
        timestamp: ts,
        signature: sign(ts, BODY),
        rawBody: BODY,
        nowSeconds: NOW,
      }),
    ).toEqual({ ok: false, reason: 'stale' });
  });

  it('rejects a timestamp too far in the future', () => {
    const ts = String(NOW + 301);
    expect(
      verifySalvageOsSignature({
        secret: SECRET,
        timestamp: ts,
        signature: sign(ts, BODY),
        rawBody: BODY,
        nowSeconds: NOW,
      }),
    ).toEqual({ ok: false, reason: 'stale' });
  });

  it('reports missing headers and a non-numeric timestamp as missing', () => {
    expect(
      verifySalvageOsSignature({
        secret: SECRET,
        timestamp: undefined,
        signature: 'sha256=abc',
        rawBody: BODY,
        nowSeconds: NOW,
      }),
    ).toEqual({ ok: false, reason: 'missing' });
    expect(
      verifySalvageOsSignature({
        secret: SECRET,
        timestamp: 'not-a-number',
        signature: 'sha256=abc',
        rawBody: BODY,
        nowSeconds: NOW,
      }),
    ).toEqual({ ok: false, reason: 'missing' });
  });

  it('rejects a signature without the sha256= prefix', () => {
    const ts = String(NOW);
    const bare = sign(ts, BODY).slice('sha256='.length);
    expect(
      verifySalvageOsSignature({
        secret: SECRET,
        timestamp: ts,
        signature: bare,
        rawBody: BODY,
        nowSeconds: NOW,
      }),
    ).toEqual({ ok: false, reason: 'mismatch' });
  });
});
