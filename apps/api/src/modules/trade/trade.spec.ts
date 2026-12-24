/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any */
import { QuotesService, quoteNumber } from './quotes.service';
import { TradeAccountService } from './trade-account.service';

function accounts() {
  const rows: any[] = [];
  const prisma: any = {
    tradeAccount: {
      findUnique: async ({ where }: any) =>
        rows.find((r) => (where.userId ? r.userId === where.userId : r.id === where.id)) ?? null,
      findMany: async ({ where }: any) => rows.filter((r) => !where?.status || r.status === where.status),
      create: async ({ data }: any) => {
        const row = { id: `ta-${rows.length + 1}`, status: 'PENDING', reviewNote: null, reviewedAt: null, reviewedBy: null, ...data };
        rows.push(row);
        return row;
      },
      update: async ({ where, data }: any) =>
        Object.assign(rows.find((r) => (where.userId ? r.userId === where.userId : r.id === where.id)), data),
    },
  };
  const email = { sendAdminNotification: jest.fn(async () => undefined) };
  return { service: new TradeAccountService(prisma, email as any), rows, email };
}

describe('trade accounts', () => {
  const company = { companyName: ' Al Noor  Garage LLC ', taxNumber: '100123456700003', tradeLicenceNo: 'CN-1234567', city: 'Sharjah', country: 'UAE' };

  it('takes an application, waits for staff, and tells them', async () => {
    const t = accounts();
    const made = await t.service.apply('u1', company);
    expect(made).toMatchObject({ companyName: 'Al Noor Garage LLC', status: 'PENDING', taxNumber: '100123456700003' });
    expect(t.email.sendAdminNotification).toHaveBeenCalledTimes(1);
    expect(await t.service.mine('u2')).toBeNull();
  });

  it('needs a company name and a plausible tax number', async () => {
    const t = accounts();
    await expect(t.service.apply('u1', { companyName: ' ' })).rejects.toThrow('company name');
    await expect(t.service.apply('u1', { ...company, taxNumber: '<script>' })).rejects.toThrow('tax registration number');
    // The tax number is optional: not every country issues one to a small workshop.
    expect((await t.service.apply('u1', { companyName: 'Small Workshop' })).taxNumber).toBeNull();
  });

  it('is approved or rejected by staff, with a note', async () => {
    const t = accounts();
    const made = await t.service.apply('u1', company);
    await expect(t.service.decide(made.id, { status: 'MAYBE' }, 'admin')).rejects.toThrow('APPROVED or REJECTED');
    await expect(t.service.decide('nope', { status: 'APPROVED' }, 'admin')).rejects.toThrow('not found');
    const approved = await t.service.decide(made.id, { status: 'APPROVED', note: 'Licence checked' }, 'admin');
    expect(approved).toMatchObject({ status: 'APPROVED', reviewNote: 'Licence checked', reviewedBy: 'admin' });
    expect(await t.service.list('APPROVED')).toHaveLength(1);
    expect(await t.service.list('PENDING')).toHaveLength(0);
  });

  it('goes back for review when an approved company changes who it is, not when it moves city', async () => {
    const t = accounts();
    const made = await t.service.apply('u1', company);
    await t.service.decide(made.id, { status: 'APPROVED' }, 'admin');

    expect((await t.service.apply('u1', { ...company, city: 'Dubai' })).status).toBe('APPROVED');
    const renamed = await t.service.apply('u1', { ...company, companyName: 'Another Company LLC' });
    expect(renamed).toMatchObject({ status: 'PENDING', reviewedBy: null });
    expect(t.email.sendAdminNotification).toHaveBeenCalledTimes(2);
  });
});

function quotes() {
  const rows: any[] = [];
  let results: Record<string, any> = {};
  const prisma: any = {
    quote: {
      count: async ({ where }: any) => rows.filter((r) => r.userId === where.userId).length,
      findMany: async ({ where }: any) => rows.filter((r) => r.userId === where.userId),
      findFirst: async ({ where }: any) => rows.find((r) => r.id === where.id && r.userId === where.userId) ?? null,
      create: async ({ data }: any) => {
        const row = { id: `q-${rows.length + 1}`, createdAt: new Date(), ...data, lines: data.lines.create };
        rows.push(row);
        return row;
      },
      deleteMany: async ({ where }: any) => {
        const at = rows.findIndex((r) => r.id === where.id && r.userId === where.userId);
        if (at < 0) return { count: 0 };
        rows.splice(at, 1);
        return { count: 1 };
      },
    },
  };
  const search = { browseParts: jest.fn(async ({ q }: any) => results[q] ?? { items: [] }) };
  return { service: new QuotesService(prisma, search as any), rows, search, find: (r: Record<string, any>) => { results = r; } };
}

describe('quotes from a parts list', () => {
  const listing = (id: string, price: number, inStock = true) => ({ id, title: `Part ${id}`, offers: [{ price, currency: 'aed', inStock }] });

  it('keeps every line, matched or not, with the price it found that day', async () => {
    const t = quotes();
    t.find({
      '17118743664': { items: [listing('radiator', 850)] },
      'bmw e90 control arm': { items: [listing('near', 300)], relaxed: true },
      'sold out part': { items: [listing('sold', 99, false)] },
    });
    const quote = await t.service.create('u1', {
      reference: ' Job 4411 ',
      lines: [{ text: '17118743664', quantity: 2 }, { text: 'bmw e90 control arm' }, { text: 'sold out part', quantity: '3' }, { text: 'never heard of it' }, { text: '  ' }],
    });

    expect(quote.reference).toBe('Job 4411');
    expect(quote.number).toMatch(/^Q-\d{6}-[A-Z2-9]{4}$/);
    expect(quote.lines.map((line: any) => [line.text, line.quantity, line.canonicalPartId, line.unitPrice, line.currency])).toEqual([
      ['17118743664', 2, 'radiator', 850, 'AED'],
      // Found only by loosening the words: not a match.
      ['bmw e90 control arm', 1, null, null, null],
      // Listed but with no unit to sell: matched, with no price to quote.
      ['sold out part', 3, 'sold', null, null],
      ['never heard of it', 1, null, null, null],
    ]);
  });

  it('treats a failed search as "not found", so the list is still saved', async () => {
    const t = quotes();
    t.search.browseParts.mockRejectedValue(new Error('search down'));
    const quote = await t.service.create('u1', { lines: [{ text: '8K0501529N', quantity: 1 }] });
    expect(quote.lines[0]).toMatchObject({ text: '8K0501529N', canonicalPartId: null });
  });

  it('refuses an empty list and one over fifty lines', async () => {
    const t = quotes();
    await expect(t.service.create('u1', { lines: [] })).rejects.toThrow('at least one part');
    await expect(t.service.create('u1', { lines: 'x' })).rejects.toThrow('at least one part');
    const many = Array.from({ length: 51 }, (_, i) => ({ text: `part ${i}` }));
    await expect(t.service.create('u1', { lines: many })).rejects.toThrow('50 parts');
  });

  it('shows and removes a quote only for its own buyer', async () => {
    const t = quotes();
    const quote = await t.service.create('u1', { lines: [{ text: 'brake pads' }] });
    await expect(t.service.get('u2', quote.id)).rejects.toThrow('Quote not found');
    await expect(t.service.remove('u2', quote.id)).rejects.toThrow('Quote not found');
    expect((await t.service.list('u1'))[0]).toMatchObject({ lineCount: 1, matchedCount: 0 });
    expect(await t.service.remove('u1', quote.id)).toEqual({ removed: true });
  });

  it('numbers a quote by its day', () => {
    expect(quoteNumber(new Date('2026-12-25T10:00:00Z'))).toMatch(/^Q-261225-[A-Z2-9]{4}$/);
  });
});
