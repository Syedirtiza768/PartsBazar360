/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any */
import { PhoneSignInService } from './phone-sign-in.service';

const PHONE = '+971501234567';

/** In-memory tables, enough for the queries this service makes. */
function build(seed: { users?: any[]; customers?: any[] } = {}) {
  const challenges: any[] = [];
  const users: any[] = (seed.users ?? []).map((u) => ({ ...u }));
  const customers: any[] = (seed.customers ?? []).map((c) => ({ ...c }));
  const texts: string[] = [];
  let sendFails = false;

  const matches = (row: any, where: any) =>
    Object.entries(where ?? {}).every(([key, value]: [string, any]) =>
      value && typeof value === 'object' && 'gte' in value
        ? row[key] >= value.gte
        : row[key] === value,
    );
  const table = (rows: any[], prefix: string) => ({
    findUnique: async ({ where }: any) => rows.find((r) => matches(r, where)) ?? null,
    findMany: async ({ where }: any) =>
      rows.filter((r) =>
        Object.entries(where ?? {}).every(([key, value]: [string, any]) =>
          value && typeof value === 'object' && 'in' in value ? value.in.includes(r[key]) : r[key] === value,
        ),
      ),
    findFirst: async ({ where }: any) =>
      [...rows].reverse().find((r) => matches(r, where)) ?? null,
    count: async ({ where }: any) => rows.filter((r) => matches(r, where)).length,
    create: async ({ data }: any) => {
      const row = {
        id: `${prefix}-${rows.length + 1}`,
        attempts: 0,
        maxAttempts: 5,
        lastSentAt: new Date(),
        consumedAt: null,
        deliveryStatus: 'PENDING',
        createdAt: new Date(),
        ...data,
      };
      rows.push(row);
      return row;
    },
    update: async ({ where, data }: any) => Object.assign(rows.find((r) => matches(r, where)), data),
    updateMany: async ({ where, data }: any) => {
      const hit = rows.filter((r) => matches(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    },
  });

  const prisma: any = {
    signInChallenge: table(challenges, 'challenge'),
    user: table(users, 'user'),
    customer: table(customers, 'customer'),
    $transaction: async (work: any) =>
      Array.isArray(work) ? Promise.all(work) : work(prisma),
  };
  const sms = {
    sendOtpSms: jest.fn(async (_phone: string, code: string) => {
      if (sendFails) throw new Error('provider down');
      texts.push(code);
    }),
  };
  const auth = {
    issueSessionForUser: jest.fn(async (userId: string) => ({
      user: { id: userId },
      accessToken: `token-for-${userId}`,
    })),
  };
  const service = new PhoneSignInService(prisma, sms as any, auth as any);
  return {
    service, challenges, users, customers, texts, sms, auth,
    failSends: () => { sendFails = true; },
    /** Lets a second code be requested without waiting out the cooldown. */
    skipCooldown: () => challenges.forEach((c) => { c.lastSentAt = new Date(Date.now() - 60_000); }),
  };
}

describe('sign in with a mobile number and a code', () => {
  it('texts a code, stores only its hash, and says nothing about accounts', async () => {
    const t = build({ users: [{ id: 'u1', phone: PHONE, role: 'BUYER' }] });
    const known = await t.service.request('050 123 4567', '10.0.0.1', 'agent');
    const unknown = await build().service.request('050 123 4567');

    expect(t.texts).toHaveLength(1);
    expect(t.challenges[0].codeHash).not.toContain(t.texts[0]);
    expect(t.challenges[0].requestIpHash).not.toBe('10.0.0.1');
    // The same answer whether or not the number has an account.
    expect(Object.keys(known).sort()).toEqual(Object.keys(unknown).sort());
    expect(known.maskedPhone).not.toContain('1234567');
    // Asking creates no account.
    expect(build().users).toHaveLength(0);
  });

  it('creates a buyer account for a new number only once the code matches', async () => {
    const t = build();
    const { challengeId } = await t.service.request(PHONE);
    expect(t.users).toHaveLength(0);

    const session = await t.service.verify(challengeId, t.texts[0]!);
    expect(t.users).toHaveLength(1);
    expect(t.users[0]).toMatchObject({ phone: PHONE, role: 'BUYER', phoneVerified: true });
    expect(t.users[0].phoneProvenAt).toBeInstanceOf(Date);
    expect(t.users[0].customerId).toBe(t.customers[0].id);
    expect(session.accessToken).toBe(`token-for-${t.users[0].id}`);
  });

  it('opens the account a guest checkout filed its orders under', async () => {
    const t = build({ customers: [{ id: 'c1', phoneNormalized: PHONE, name: 'Guest Buyer' }] });
    const { challengeId } = await t.service.request(PHONE);
    await t.service.verify(challengeId, t.texts[0]!);
    // Linked to the existing customer, so its orders are this account's.
    expect(t.customers).toHaveLength(1);
    expect(t.users[0]).toMatchObject({ customerId: 'c1', name: 'Guest Buyer' });
  });

  it('finds a guest order stored without the plus sign, but never guesses from a local number', async () => {
    // Stored by a checkout with the code switched off: the digits as typed.
    const full = build({ customers: [{ id: 'c1', phoneNormalized: '971501234567', name: 'Guest' }] });
    const a = await full.service.request(PHONE);
    await full.service.verify(a.challengeId, full.texts[0]!);
    expect(full.customers).toHaveLength(1);
    expect(full.customers[0].phoneNormalized).toBe(PHONE);
    expect(full.users[0].customerId).toBe('c1');

    // "0501234567" names no country: it is not linked, a new customer is made.
    const local = build({ customers: [{ id: 'c1', phoneNormalized: '0501234567' }] });
    const b = await local.service.request(PHONE);
    await local.service.verify(b.challengeId, local.texts[0]!);
    expect(local.customers).toHaveLength(2);
    expect(local.users[0].customerId).not.toBe('c1');
  });

  it('refuses a wrong code, and stops after five', async () => {
    const t = build();
    const { challengeId } = await t.service.request(PHONE);
    const wrong = t.texts[0] === '000000' ? '000001' : '000000';
    for (let i = 0; i < 4; i++)
      await expect(t.service.verify(challengeId, wrong)).rejects.toThrow('incorrect');
    await expect(t.service.verify(challengeId, wrong)).rejects.toThrow('Too many');
    // The right code no longer works on a spent challenge.
    await expect(t.service.verify(challengeId, t.texts[0]!)).rejects.toThrow('Request a new code');
    expect(t.users).toHaveLength(0);
  });

  it('accepts a code once, and not after it expires or is replaced', async () => {
    const t = build();
    const first = await t.service.request(PHONE);
    await t.service.verify(first.challengeId, t.texts[0]!);
    await expect(t.service.verify(first.challengeId, t.texts[0]!)).rejects.toThrow('Request a new code');

    t.skipCooldown();
    const second = await t.service.request(PHONE);
    t.skipCooldown();
    const third = await t.service.request(PHONE);
    // The second code was retired when the third was sent.
    await expect(t.service.verify(second.challengeId, t.texts[1]!)).rejects.toThrow('Request a new code');
    t.challenges.find((c) => c.id === third.challengeId).expiresAt = new Date(Date.now() - 1000);
    await expect(t.service.verify(third.challengeId, t.texts[2]!)).rejects.toThrow('expired');
    await expect(t.service.verify('', '123456')).rejects.toThrow('Request a new code');
    await expect(t.service.verify(third.challengeId, '12ab')).rejects.toThrow('6-digit');
  });

  it('limits how often a code can be sent', async () => {
    const t = build();
    await t.service.request(PHONE);
    await expect(t.service.request(PHONE)).rejects.toThrow('Please wait');
    for (let i = 0; i < 4; i++) { t.skipCooldown(); await t.service.request(PHONE); }
    t.skipCooldown();
    await expect(t.service.request(PHONE)).rejects.toThrow('Too many code requests');
    expect(t.texts).toHaveLength(5);
  });

  it('signs nobody in when the text cannot be sent', async () => {
    const t = build();
    t.failSends();
    await expect(t.service.request(PHONE)).rejects.toThrow('could not send the code');
    expect(t.challenges[0]).toMatchObject({ deliveryStatus: 'FAILED' });
    await expect(t.service.verify(t.challenges[0].id, '123456')).rejects.toThrow('Request a new code');
  });

  it('never opens a staff or seller account by phone', async () => {
    for (const role of ['ADMIN', 'SELLER', 'SUPPORT_AGENT']) {
      const t = build({ users: [{ id: 'staff', phone: PHONE, role, passwordHash: 'x' }] });
      const { challengeId } = await t.service.request(PHONE);
      await expect(t.service.verify(challengeId, t.texts[0]!)).rejects.toThrow('email and password');
      expect(t.auth.issueSessionForUser).not.toHaveBeenCalled();
      expect(t.users[0].passwordHash).toBe('x');
    }
  });

  it('retires a password set by someone who never proved the number', async () => {
    // Made at a checkout while the code was switched off.
    const unproven = build({ users: [{ id: 'u1', phone: PHONE, role: 'BUYER', passwordHash: 'typed-by-anyone', phoneProvenAt: null }] });
    const a = await unproven.service.request(PHONE);
    await unproven.service.verify(a.challengeId, unproven.texts[0]!);
    expect(unproven.users[0].passwordHash).toBeNull();
    expect(unproven.users[0].phoneProvenAt).toBeInstanceOf(Date);

    // A password set after the number was proved is kept.
    const proven = build({ users: [{ id: 'u1', phone: PHONE, role: 'BUYER', passwordHash: 'the-owners', phoneProvenAt: new Date('2026-11-01') }] });
    const b = await proven.service.request(PHONE);
    await proven.service.verify(b.challengeId, proven.texts[0]!);
    expect(proven.users[0].passwordHash).toBe('the-owners');
  });

  it('does not guess between two accounts that claim one number', async () => {
    const t = build({
      customers: [{ id: 'c1', phoneNormalized: PHONE }],
      users: [
        { id: 'by-phone', phone: PHONE, role: 'BUYER', customerId: null },
        { id: 'by-customer', phone: null, role: 'BUYER', customerId: 'c1' },
      ],
    });
    const { challengeId } = await t.service.request(PHONE);
    await expect(t.service.verify(challengeId, t.texts[0]!)).rejects.toThrow('two accounts');
    expect(t.auth.issueSessionForUser).not.toHaveBeenCalled();
  });

  it('refuses something that is not a mobile number', async () => {
    await expect(build().service.request('12')).rejects.toThrow('valid mobile number');
  });
});
