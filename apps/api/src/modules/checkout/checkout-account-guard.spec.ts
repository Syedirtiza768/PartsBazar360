/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any */
import { CheckoutIdentityService } from './checkout-identity.service';

/**
 * After payment a buyer may set a password. Who may set one on an account
 * that already exists depends on whether the checkout proved the number.
 */
describe('account creation after checkout', () => {
  function build(opts: { existing: any; codeMatched: boolean }) {
    const prisma: any = {
      order: { findUnique: jest.fn().mockResolvedValue({ status: 'PAID' }) },
      user: {
        findUnique: jest.fn().mockResolvedValue(opts.existing),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'user-1', ...data })),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'user-new', ...data })),
      },
      checkoutEvent: {
        findFirst: jest.fn().mockResolvedValue(opts.codeMatched ? { id: 'event-1' } : null),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const auth = {
      hashPassword: (password: string) => `hashed:${password}`,
      issueSessionForUser: jest.fn().mockResolvedValue({ accessToken: 'token' }),
    };
    const service = new CheckoutIdentityService(prisma, {} as any, auth as any);
    jest.spyOn(service as any, 'authorize').mockResolvedValue({
      customerId: 'customer-1',
      customer: { id: 'customer-1', phoneNormalized: '+971501234567', name: 'Buyer' },
    });
    jest.spyOn(service, 'trackEvent').mockResolvedValue(undefined as any);
    return { service, prisma };
  }

  it('does not set a password on an existing account when the number was only typed', async () => {
    // The account was opened by its owner signing in with a code; it has no password.
    const { service, prisma } = build({ existing: { id: 'user-1', passwordHash: null, role: 'BUYER' }, codeMatched: false });
    const result = await service.createAccount('checkout-1', undefined, 'a-new-password');
    expect(result).toEqual({ created: false, accountExists: true });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('sets it when the checkout matched a code, and records the number as proved', async () => {
    const { service, prisma } = build({ existing: { id: 'user-1', passwordHash: null, role: 'BUYER' }, codeMatched: true });
    const result = await service.createAccount('checkout-1', 'token', 'a-new-password');
    expect(result.created).toBe(true);
    const data = prisma.user.update.mock.calls[0][0].data;
    expect(data.passwordHash).toBe('hashed:a-new-password');
    expect(data.phoneProvenAt).toBeInstanceOf(Date);
  });

  it('marks a new account as unproved when the number was only typed', async () => {
    const typed = build({ existing: null, codeMatched: false });
    await typed.service.createAccount('checkout-1', undefined, 'a-new-password');
    expect(typed.prisma.user.create.mock.calls[0][0].data.phoneProvenAt).toBeNull();

    const matched = build({ existing: null, codeMatched: true });
    await matched.service.createAccount('checkout-1', 'token', 'a-new-password');
    expect(matched.prisma.user.create.mock.calls[0][0].data.phoneProvenAt).toBeInstanceOf(Date);
  });

  it('leaves an account that has a password alone', async () => {
    const { service, prisma } = build({ existing: { id: 'user-1', passwordHash: 'set', role: 'BUYER' }, codeMatched: true });
    expect(await service.createAccount('checkout-1', 'token', 'a-new-password')).toEqual({ created: false, accountExists: true });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
