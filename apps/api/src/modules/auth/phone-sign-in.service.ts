import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  createHash,
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'crypto';
import { PrismaService } from '../../prisma.service';
import { SmsGlobalService } from '../sms/smsglobal.service';
import { AuthService } from './auth.service';
import { maskPhone, normalizePhone } from './phone.util';

const CODE_EXPIRY_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 45 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_SENDS_PER_PHONE = 5;
const MAX_SENDS_PER_IP = 20;

/**
 * Sign in to a buyer account with a mobile number and a texted code.
 *
 * The code proves the number, so the account it opens is the one a checkout
 * with that number files its orders under (`Customer`): a buyer who checked
 * out as a guest finds those orders here without ever setting a password.
 *
 * Rules that keep this safe:
 *
 *   - There is no bypass. The checkout's `CHECKOUT_OTP_BYPASS` switch does not
 *     apply: without a sent and matched code nobody is signed in.
 *   - A request never says whether the number has an account, and creates
 *     nothing. The account is made only when a code is matched.
 *   - Only buyer accounts. A staff or seller account that carries the number
 *     is refused, so a phone cannot open a back-office role.
 *   - An account can exist for a number nobody proved (made at a checkout
 *     while the code was switched off). The first time the number's holder
 *     proves it here, that account's password is retired: whoever set it never
 *     showed they hold the number.
 */
@Injectable()
export class PhoneSignInService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsGlobalService,
    private readonly auth: AuthService,
  ) {}

  async request(phone: string, requestIp?: string, userAgent?: string) {
    const phoneNormalized = normalizePhone(phone);
    const now = new Date();
    const windowStart = new Date(now.getTime() - RATE_WINDOW_MS);
    const requestIpHash = requestIp ? this.hashPrivate(requestIp) : null;
    const deviceHash = userAgent ? this.hashPrivate(userAgent) : null;

    const [latest, phoneSends, ipSends] = await Promise.all([
      this.prisma.signInChallenge.findFirst({
        where: { phoneNormalized, deliveryStatus: 'SENT' },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.signInChallenge.count({
        where: { phoneNormalized, createdAt: { gte: windowStart } },
      }),
      requestIpHash
        ? this.prisma.signInChallenge.count({
            where: { requestIpHash, createdAt: { gte: windowStart } },
          })
        : Promise.resolve(0),
    ]);

    if (latest) {
      const sinceLast = now.getTime() - latest.lastSentAt.getTime();
      if (sinceLast < RESEND_COOLDOWN_MS) {
        const wait = Math.ceil((RESEND_COOLDOWN_MS - sinceLast) / 1000);
        throw new HttpException(
          `Please wait ${wait} seconds before requesting another code`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    if (phoneSends >= MAX_SENDS_PER_PHONE || ipSends >= MAX_SENDS_PER_IP) {
      throw new HttpException(
        'Too many code requests. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const code = String(randomInt(100000, 1000000));
    const challengeId = randomUUID();

    await this.prisma.$transaction([
      // One live code per number: asking again retires the earlier one.
      this.prisma.signInChallenge.updateMany({
        where: { phoneNormalized, consumedAt: null },
        data: { consumedAt: now },
      }),
      this.prisma.signInChallenge.create({
        data: {
          id: challengeId,
          phoneNormalized,
          codeHash: this.hashCode(challengeId, phoneNormalized, code),
          expiresAt: new Date(now.getTime() + CODE_EXPIRY_MS),
          requestIpHash,
          deviceHash,
        },
      }),
    ]);

    try {
      await this.sms.sendOtpSms(phoneNormalized, code);
      await this.prisma.signInChallenge.update({
        where: { id: challengeId },
        data: { deliveryStatus: 'SENT' },
      });
    } catch {
      await this.prisma.signInChallenge.update({
        where: { id: challengeId },
        data: { deliveryStatus: 'FAILED', consumedAt: new Date() },
      });
      throw new ServiceUnavailableException(
        'We could not send the code right now. Please try again, or sign in with your email and password.',
      );
    }

    return {
      sent: true,
      challengeId,
      maskedPhone: maskPhone(phoneNormalized),
      expiresInSeconds: CODE_EXPIRY_MS / 1000,
      resendAfterSeconds: RESEND_COOLDOWN_MS / 1000,
    };
  }

  async verify(challengeId: string, code: string) {
    if (!/^\d{6}$/.test(String(code ?? ''))) {
      throw new BadRequestException('Enter the 6-digit code');
    }
    const challenge = challengeId
      ? await this.prisma.signInChallenge.findUnique({
          where: { id: String(challengeId) },
        })
      : null;
    if (
      !challenge ||
      challenge.consumedAt ||
      challenge.deliveryStatus !== 'SENT'
    ) {
      throw new BadRequestException('Request a new code');
    }
    const now = new Date();
    if (challenge.expiresAt <= now) {
      await this.prisma.signInChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: now },
      });
      throw new BadRequestException('That code has expired. Request a new one.');
    }
    if (challenge.attempts >= challenge.maxAttempts) {
      throw new HttpException(
        'Too many incorrect attempts. Request a new code.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const expected = Buffer.from(challenge.codeHash, 'hex');
    const actual = Buffer.from(
      this.hashCode(challenge.id, challenge.phoneNormalized, code),
      'hex',
    );
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      const attempts = challenge.attempts + 1;
      const spent = attempts >= challenge.maxAttempts;
      await this.prisma.signInChallenge.update({
        where: { id: challenge.id },
        data: { attempts, ...(spent ? { consumedAt: now } : {}) },
      });
      throw new BadRequestException(
        spent
          ? 'Too many incorrect attempts. Request a new code.'
          : 'That code is incorrect. Try again.',
      );
    }

    const userId = await this.openAccount(challenge.id, challenge.phoneNormalized, now);
    return this.auth.issueSessionForUser(userId);
  }

  /**
   * The buyer account for a number that has just been proved: the one that
   * carries it, else the one linked to its checkout customer, else a new one.
   */
  private async openAccount(challengeId: string, phone: string, now: Date) {
    return this.prisma.$transaction(async (tx) => {
      // Consume first, and only once: two matching requests cannot both pass.
      const spent = await tx.signInChallenge.updateMany({
        where: { id: challengeId, consumedAt: null },
        data: { consumedAt: now },
      });
      if (spent.count !== 1) throw new BadRequestException('Request a new code');

      const customer =
        (await tx.customer.findUnique({ where: { phoneNormalized: phone } })) ??
        (await this.customerTypedWithoutPlus(tx, phone)) ??
        (await tx.customer.create({
          data: { phoneNormalized: phone, phoneVerifiedAt: now },
        }));

      const byPhone = await tx.user.findUnique({ where: { phone } });
      const byCustomer = await tx.user.findUnique({
        where: { customerId: customer.id },
      });
      if (byPhone && byCustomer && byPhone.id !== byCustomer.id) {
        throw new ConflictException(
          'This number is on two accounts. Contact us and we will join them.',
        );
      }
      const existing = byPhone ?? byCustomer;

      if (!existing) {
        const created = await tx.user.create({
          data: {
            phone,
            phoneVerified: true,
            phoneProvenAt: now,
            customerId: customer.id,
            name: customer.name,
            role: 'BUYER',
          },
        });
        await tx.customer.update({
          where: { id: customer.id },
          data: { phoneVerifiedAt: now },
        });
        return created.id;
      }

      if (existing.role !== 'BUYER') {
        throw new ForbiddenException(
          'Sign in with your email and password for this account.',
        );
      }
      if (existing.customerId && existing.customerId !== customer.id) {
        throw new ConflictException(
          'This number is on two accounts. Contact us and we will join them.',
        );
      }

      await tx.user.update({
        where: { id: existing.id },
        data: {
          phone,
          phoneVerified: true,
          phoneProvenAt: now,
          customerId: customer.id,
          // Set by someone who never proved the number: retire it.
          ...(existing.passwordHash && !existing.phoneProvenAt
            ? { passwordHash: null }
            : {}),
        },
      });
      await tx.customer.update({
        where: { id: customer.id },
        data: { phoneVerifiedAt: now },
      });
      return existing.id;
    });
  }

  /**
   * The checkout customer for this number when it was stored without its
   * "+" (a checkout with the code switched off keeps the digits as typed:
   * "971501234567", "00971501234567"). Only the full international digits
   * count: a local form such as "0501234567" names no country, so it could be
   * someone else's number and is left alone.
   *
   * The row is rewritten to the proved form, so a later checkout with the
   * code on finds this customer instead of making a second one.
   */
  private async customerTypedWithoutPlus(tx: any, phone: string) {
    const digits = phone.replace(/\D/g, '');
    const candidates = await tx.customer.findMany({
      where: { phoneNormalized: { in: [digits, `00${digits}`] } },
      take: 2,
    });
    if (candidates.length !== 1) return null;
    return tx.customer.update({
      where: { id: candidates[0].id },
      data: { phoneNormalized: phone },
    });
  }

  private secret() {
    const secret =
      process.env.OTP_HASH_SECRET ||
      process.env.AUTH_JWT_SECRET ||
      process.env.JWT_SECRET;
    if (!secret && process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('Sign-in by code is not configured');
    }
    return secret || 'partsbazar-sign-in-dev-secret';
  }

  private hashCode(id: string, phone: string, code: string) {
    return createHmac('sha256', this.secret())
      .update(`sign-in:${id}:${phone}:${code}`)
      .digest('hex');
  }

  private hashPrivate(value: string) {
    return createHash('sha256').update(`${this.secret()}:${value}`).digest('hex');
  }
}
