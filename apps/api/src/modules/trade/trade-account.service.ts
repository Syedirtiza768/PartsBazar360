import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma.service';
import { EmailService } from '../email/email.service';

export type TradeStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface TradeAccountInput {
  companyName?: unknown;
  tradeLicenceNo?: unknown;
  taxNumber?: unknown;
  contactName?: unknown;
  city?: unknown;
  country?: unknown;
}

const clean = (value: unknown, max: number): string | null => {
  const text =
    typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return text || null;
};

const escape = (value: string | null) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Company details on a buyer account.
 *
 * A workshop or trader applies once; staff approve it. Approval changes no
 * price: it records who the company is, so its name and tax number can be
 * printed on order documents and staff know they are dealing with a trade
 * buyer. Trade prices, when the business sets them, attach here.
 */
@Injectable()
export class TradeAccountService {
  private readonly logger = new Logger(TradeAccountService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
  ) {}

  async mine(userId: string) {
    return this.prisma.tradeAccount.findUnique({ where: { userId } });
  }

  /**
   * Apply, or correct the details. Changing an approved account's company
   * name or tax number sends it back for review: what was approved is the
   * company as it was described.
   */
  async apply(userId: string, input: TradeAccountInput) {
    const companyName = clean(input.companyName, 120);
    if (!companyName || companyName.length < 2) {
      throw new BadRequestException('Enter the company name');
    }
    const taxNumber = clean(input.taxNumber, 40);
    if (taxNumber && !/^[A-Za-z0-9 ./-]{5,40}$/.test(taxNumber)) {
      throw new BadRequestException(
        'Enter the tax registration number as it is printed on your certificate',
      );
    }
    const data = {
      companyName,
      taxNumber,
      tradeLicenceNo: clean(input.tradeLicenceNo, 60),
      contactName: clean(input.contactName, 80),
      city: clean(input.city, 60),
      country: clean(input.country, 60),
    };

    const existing = await this.prisma.tradeAccount.findUnique({
      where: { userId },
    });
    if (!existing) {
      const created = await this.prisma.tradeAccount.create({
        data: { userId, ...data },
      });
      this.tellStaff(created.companyName, created.city, created.country);
      return created;
    }

    const identityChanged =
      existing.companyName !== data.companyName ||
      (existing.taxNumber ?? null) !== data.taxNumber ||
      (existing.tradeLicenceNo ?? null) !== data.tradeLicenceNo;
    const backToReview = existing.status !== 'PENDING' && identityChanged;
    const updated = await this.prisma.tradeAccount.update({
      where: { userId },
      data: {
        ...data,
        ...(backToReview
          ? { status: 'PENDING', reviewNote: null, reviewedAt: null, reviewedBy: null }
          : {}),
      },
    });
    if (backToReview) this.tellStaff(updated.companyName, updated.city, updated.country);
    return updated;
  }

  /** Staff: applications, newest first. */
  async list(status?: string) {
    const wanted = ['PENDING', 'APPROVED', 'REJECTED'].includes(String(status))
      ? String(status)
      : undefined;
    return this.prisma.tradeAccount.findMany({
      where: wanted ? { status: wanted } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        user: { select: { id: true, email: true, phone: true, name: true } },
      },
    });
  }

  /** Staff: approve or reject, with an optional note the buyer sees. */
  async decide(
    id: string,
    decision: { status?: unknown; note?: unknown },
    staffUserId: string,
  ) {
    if (decision.status !== 'APPROVED' && decision.status !== 'REJECTED') {
      throw new BadRequestException('Choose APPROVED or REJECTED');
    }
    const account = await this.prisma.tradeAccount.findUnique({ where: { id } });
    if (!account) throw new NotFoundException('Trade account not found');
    return this.prisma.tradeAccount.update({
      where: { id },
      data: {
        status: decision.status,
        reviewNote: clean(decision.note, 300),
        reviewedAt: new Date(),
        reviewedBy: staffUserId,
      },
    });
  }

  private tellStaff(company: string, city: string | null, country: string | null) {
    void this.email
      .sendAdminNotification(
        'Trade account to review',
        `<p><strong>${escape(company)}</strong>${city || country ? `, ${escape([city, country].filter(Boolean).join(', '))}` : ''} has applied for a trade account.</p><p>Review it in the admin console under Trade accounts.</p>`,
      )
      .catch((error) =>
        this.logger.warn(`Trade account notice not sent: ${error?.message || error}`),
      );
  }
}
