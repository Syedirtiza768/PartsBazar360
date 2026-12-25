/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any */
import { PartAlertsService, alertQueryKey } from './part-alerts.service';

const NOW = new Date('2026-12-25T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);

function build(opts: { user?: any } = {}) {
  const alerts: any[] = [];
  const user = opts.user ?? { email: 'buyer@example.com', phone: null, role: 'BUYER' };
  let results: any = { items: [], total: 0 };

  const prisma: any = {
    partAlert: {
      findMany: async ({ where, take }: any) => {
        let rows = alerts.filter((a) => (where?.userId ? a.userId === where.userId : true));
        if (where?.OR) rows = rows.filter((a) => a.lastCheckedAt === null || a.lastCheckedAt < where.OR[1].lastCheckedAt.lt);
        return rows.slice(0, take ?? rows.length).map((a) => ({ ...a, user }));
      },
      findUnique: async ({ where }: any) =>
        alerts.find((a) => a.userId === where.userId_queryKey.userId && a.queryKey === where.userId_queryKey.queryKey) ?? null,
      count: async ({ where }: any) => alerts.filter((a) => a.userId === where.userId).length,
      create: async ({ data }: any) => {
        const row = { id: `alert-${alerts.length + 1}`, createdAt: NOW, lastSeenAt: NOW, lastCheckedAt: null, lastNotifiedAt: null, notifiedCount: 0, ...data };
        alerts.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const row = alerts.find((a) => a.id === where.id);
        const { notifiedCount, ...rest } = data;
        Object.assign(row, rest);
        if (notifiedCount?.increment) row.notifiedCount += notifiedCount.increment;
        return row;
      },
      delete: async ({ where }: any) => alerts.splice(alerts.findIndex((a) => a.id === where.id), 1)[0],
      deleteMany: async ({ where }: any) => {
        const at = alerts.findIndex((a) => a.id === where.id && a.userId === where.userId);
        if (at < 0) return { count: 0 };
        alerts.splice(at, 1);
        return { count: 1 };
      },
    },
  };
  const search = { browseParts: jest.fn(async () => results) };
  const email = { sendPartAlert: jest.fn(async () => undefined) };
  const sms = { sendPartAlertSms: jest.fn(async () => undefined) };
  const service = new PartAlertsService(prisma, search as any, email as any, sms as any);
  const listing = (id: string, createdAt: Date, inStock = true) => ({ id, slug: `slug-${id}`, title: `Part ${id}`, createdAt: createdAt.toISOString(), offers: [{ inStock }] });
  return { service, alerts, search, email, sms, listing, find: (r: any) => { results = r; } };
}

describe('part alerts: what a buyer can keep', () => {
  it('keeps one alert per buyer and search, however it is typed', async () => {
    const t = build();
    const first = await t.service.create('u1', '  BMW   E90  radiator ');
    const again = await t.service.create('u1', 'bmw e90 radiator');
    expect(again.id).toBe(first.id);
    expect(first.query).toBe('BMW E90 radiator');
    expect(alertQueryKey(' 17 11 8 743 664 ')).toBe('17 11 8 743 664');
    expect(await t.service.list('u2')).toEqual([]);
  });

  it('refuses a search too short or too long to mean a part, and more than twenty alerts', async () => {
    const t = build();
    for (const bad of ['', 'ab', 'x'.repeat(121), null, 42])
      await expect(t.service.create('u1', bad)).rejects.toThrow('3 to 120 characters');
    for (let i = 0; i < 20; i++) await t.service.create('u1', `part number ${i}`);
    await expect(t.service.create('u1', 'one more part')).rejects.toThrow('20 alerts');
  });

  it('removes only the buyer\'s own alert', async () => {
    const t = build();
    const mine = await t.service.create('u1', 'bentley headlight');
    await expect(t.service.remove('u2', mine.id)).rejects.toThrow('Alert not found');
    expect(await t.service.remove('u1', mine.id)).toEqual([]);
  });
});

describe('part alerts: when a buyer is told', () => {
  it('writes when a listing created after the alert matches, naming it', async () => {
    const t = build();
    await t.service.create('u1', '17118743664');
    t.alerts[0].lastSeenAt = hoursAgo(48);
    t.find({ items: [t.listing('new', hoursAgo(2)), t.listing('old', hoursAgo(72))] });

    expect(await t.service.checkDue(25, NOW)).toMatchObject({ checked: 1, notified: 1 });
    expect(t.email.sendPartAlert).toHaveBeenCalledWith('buyer@example.com', {
      query: '17118743664',
      matches: [{ id: 'new', slug: 'slug-new', title: 'Part new' }],
    });
    expect(t.alerts[0]).toMatchObject({ notifiedCount: 1, lastNotifiedAt: NOW, lastSeenAt: NOW });
  });

  it('says nothing for an old listing, a sold-out one, a loosened search or a failed one', async () => {
    const t = build();
    await t.service.create('u1', 'bmw e90 radiator');
    t.alerts[0].lastSeenAt = hoursAgo(48);
    const cases = [
      { items: [t.listing('old', hoursAgo(72))] },
      { items: [t.listing('sold', hoursAgo(1), false)] },
      { items: [t.listing('near', hoursAgo(1))], relaxed: true },
      { items: [t.listing('new', hoursAgo(1))], searchFailed: true },
      { items: [] },
    ];
    for (const found of cases) {
      t.alerts[0].lastCheckedAt = null;
      t.find(found);
      expect((await t.service.checkDue(25, NOW)).notified).toBe(0);
    }
    expect(t.email.sendPartAlert).not.toHaveBeenCalled();
    // Looked at, but nothing is marked as seen.
    expect(t.alerts[0]).toMatchObject({ lastCheckedAt: NOW, notifiedCount: 0 });
  });

  it('writes at most once a day, and keeps today\'s match for tomorrow', async () => {
    const t = build();
    await t.service.create('u1', 'bentley bentayga headlight');
    Object.assign(t.alerts[0], { lastSeenAt: hoursAgo(10), lastNotifiedAt: hoursAgo(10), notifiedCount: 1 });
    t.find({ items: [t.listing('new', hoursAgo(1))] });

    expect((await t.service.checkDue(25, NOW)).notified).toBe(0);
    expect(t.alerts[0].lastSeenAt).toEqual(hoursAgo(10));

    const tomorrow = new Date(NOW.getTime() + 20 * 3600_000);
    expect((await t.service.checkDue(25, tomorrow)).notified).toBe(1);
  });

  it('stops after three messages and removes the alert', async () => {
    const t = build();
    await t.service.create('u1', 'audi a4 control arm');
    Object.assign(t.alerts[0], { lastSeenAt: hoursAgo(48), lastNotifiedAt: hoursAgo(48), notifiedCount: 2 });
    t.find({ items: [t.listing('new', hoursAgo(1))] });
    expect(await t.service.checkDue(25, NOW)).toMatchObject({ notified: 1, finished: 1 });
    expect(t.alerts).toHaveLength(0);
  });

  it('does not look at an alert again within half an hour', async () => {
    const t = build();
    await t.service.create('u1', 'lexus lx570 control arm');
    t.alerts[0].lastCheckedAt = new Date(NOW.getTime() - 10 * 60_000);
    expect((await t.service.checkDue(25, NOW)).checked).toBe(0);
    expect(t.search.browseParts).not.toHaveBeenCalled();
  });

  it('texts an account that has a number and no email, and writes to nobody else', async () => {
    const byPhone = build({ user: { email: null, phone: '+971501234567', role: 'BUYER' } });
    await byPhone.service.create('u1', '8K0501529N');
    byPhone.alerts[0].lastSeenAt = hoursAgo(48);
    byPhone.find({ items: [byPhone.listing('new', hoursAgo(1))] });
    expect((await byPhone.service.checkDue(25, NOW)).notified).toBe(1);
    expect(byPhone.sms.sendPartAlertSms).toHaveBeenCalledWith('+971501234567', '8K0501529N');

    for (const user of [
      { email: null, phone: null, role: 'BUYER' },
      { email: '971501234567@guest.partsbazar360.com', phone: null, role: 'BUYER' },
      { email: 'staff@example.com', phone: null, role: 'ADMIN' },
    ]) {
      const t = build({ user });
      await t.service.create('u1', '8K0501529N');
      t.alerts[0].lastSeenAt = hoursAgo(48);
      t.find({ items: [t.listing('new', hoursAgo(1))] });
      expect((await t.service.checkDue(25, NOW)).notified).toBe(0);
      expect(t.email.sendPartAlert).not.toHaveBeenCalled();
      expect(t.sms.sendPartAlertSms).not.toHaveBeenCalled();
    }
  });

  it('carries on when one alert fails', async () => {
    const t = build();
    await t.service.create('u1', 'first part number');
    await t.service.create('u1', 'second part number');
    t.alerts.forEach((a) => { a.lastSeenAt = hoursAgo(48); });
    t.search.browseParts.mockRejectedValueOnce(new Error('search down'));
    t.find({ items: [t.listing('new', hoursAgo(1))] });
    expect(await t.service.checkDue(25, NOW)).toMatchObject({ checked: 2, failed: 1, notified: 1 });
  });
});
