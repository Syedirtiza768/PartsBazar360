import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma.service';
import { EmailService } from '../email/email.service';
import { OpenSearchService } from '../search/opensearch.service';
import { SmsGlobalService } from '../sms/smsglobal.service';

/** Alerts one buyer may keep. */
export const ALERTS_PER_BUYER = 20;
/** An alert is looked at again no sooner than this. */
const CHECK_EVERY_MS = 30 * 60 * 1000;
/** A buyer hears about one alert at most this often. */
const NOTIFY_EVERY_MS = 24 * 60 * 60 * 1000;
/** After this many messages the alert has done its job and is removed. */
const MESSAGES_PER_ALERT = 3;
/** Parts named in one message. */
const PARTS_PER_MESSAGE = 3;

export interface PartAlertView {
  id: string;
  query: string;
  createdAt: string;
  lastNotifiedAt: string | null;
}

export interface AlertMatch {
  title: string;
  slug: string | null;
  id: string;
}

const view = (row: {
  id: string;
  query: string;
  createdAt: Date;
  lastNotifiedAt: Date | null;
}): PartAlertView => ({
  id: row.id,
  query: row.query,
  createdAt: row.createdAt.toISOString(),
  lastNotifiedAt: row.lastNotifiedAt?.toISOString() ?? null,
});

/** "  BMW   Radiator " and "bmw radiator" are one alert. */
export function alertQueryKey(query: string): string {
  return query.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * "Tell me when one arrives."
 *
 * Most of the catalogue is single used parts, so a search that finds nothing
 * today may find the part next week. A signed-in buyer keeps the search as an
 * alert; a job in the worker runs it again and writes to the buyer when a
 * listing created since then matches it exactly.
 *
 * Deliberately conservative:
 *   - only listings created after the alert (or after its last message) count;
 *   - a result the search had to loosen to find (a corrected spelling, a
 *     dropped word) is not a match, and neither is a sold-out listing;
 *   - one message per alert per day, three in all, then the alert is removed;
 *   - by email when the account has one, otherwise by text to its number.
 */
@Injectable()
export class PartAlertsService {
  private readonly logger = new Logger(PartAlertsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly search: OpenSearchService,
    private readonly email: EmailService,
    private readonly sms: SmsGlobalService,
  ) {}

  async list(userId: string): Promise<PartAlertView[]> {
    const rows = await this.prisma.partAlert.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(view);
  }

  async create(userId: string, rawQuery: unknown): Promise<PartAlertView> {
    const query =
      typeof rawQuery === 'string' ? rawQuery.replace(/\s+/g, ' ').trim() : '';
    if (query.length < 3 || query.length > 120) {
      throw new BadRequestException(
        'Describe the part in 3 to 120 characters: its number, or its name and the car.',
      );
    }
    const queryKey = alertQueryKey(query);
    const existing = await this.prisma.partAlert.findUnique({
      where: { userId_queryKey: { userId, queryKey } },
    });
    if (existing) return view(existing);

    const held = await this.prisma.partAlert.count({ where: { userId } });
    if (held >= ALERTS_PER_BUYER) {
      throw new BadRequestException(
        `You can keep ${ALERTS_PER_BUYER} alerts. Remove one to add another.`,
      );
    }
    return view(
      await this.prisma.partAlert.create({ data: { userId, query, queryKey } }),
    );
  }

  async remove(userId: string, id: string): Promise<PartAlertView[]> {
    const removed = await this.prisma.partAlert.deleteMany({
      where: { id, userId },
    });
    if (!removed.count) throw new NotFoundException('Alert not found');
    return this.list(userId);
  }

  /**
   * Look at the alerts that are due and write to the buyers whose part has
   * been listed. Returns what happened, for the runner's log line.
   */
  async checkDue(limit = 25, now = new Date()) {
    const due = await this.prisma.partAlert.findMany({
      where: {
        OR: [
          { lastCheckedAt: null },
          { lastCheckedAt: { lt: new Date(now.getTime() - CHECK_EVERY_MS) } },
        ],
      },
      orderBy: [{ lastCheckedAt: { sort: 'asc', nulls: 'first' } }],
      take: limit,
      include: { user: { select: { email: true, phone: true, role: true } } },
    });

    const result = { checked: 0, notified: 0, finished: 0, failed: 0 };
    for (const alert of due) {
      result.checked++;
      try {
        const matches = await this.newMatches(alert.query, alert.lastSeenAt);
        const quiet =
          alert.lastNotifiedAt &&
          now.getTime() - alert.lastNotifiedAt.getTime() < NOTIFY_EVERY_MS;

        if (!matches.length || quiet) {
          // Not advancing lastSeenAt keeps today's match for tomorrow's message.
          await this.prisma.partAlert.update({
            where: { id: alert.id },
            data: { lastCheckedAt: now },
          });
          continue;
        }

        const sent = await this.notify(alert.user, alert.query, matches);
        if (!sent) {
          await this.prisma.partAlert.update({
            where: { id: alert.id },
            data: { lastCheckedAt: now },
          });
          continue;
        }

        result.notified++;
        if (alert.notifiedCount + 1 >= MESSAGES_PER_ALERT) {
          await this.prisma.partAlert.delete({ where: { id: alert.id } });
          result.finished++;
        } else {
          await this.prisma.partAlert.update({
            where: { id: alert.id },
            data: {
              lastCheckedAt: now,
              lastSeenAt: now,
              lastNotifiedAt: now,
              notifiedCount: { increment: 1 },
            },
          });
        }
      } catch (error) {
        result.failed++;
        this.logger.warn(
          `Alert ${alert.id} could not be checked: ${(error as Error)?.message || error}`,
        );
        // Move on, so one bad alert does not hold the rest back.
        await this.prisma.partAlert
          .update({ where: { id: alert.id }, data: { lastCheckedAt: now } })
          .catch(() => undefined);
      }
    }
    return result;
  }

  /** In-stock listings that match the query as typed and were created after `since`. */
  private async newMatches(query: string, since: Date): Promise<AlertMatch[]> {
    const found = await this.search.browseParts({
      q: query,
      sort: 'newest',
      limit: 12,
    });
    if (found.searchFailed || found.relaxed) return [];
    return (found.items as any[])
      .filter((item) => {
        const created = item?.createdAt ? new Date(item.createdAt) : null;
        const inStock = Array.isArray(item?.offers)
          ? item.offers.some((offer: any) => offer?.inStock !== false)
          : false;
        return created && created > since && inStock;
      })
      .slice(0, PARTS_PER_MESSAGE)
      .map((item) => ({
        id: String(item.id),
        slug: item.slug ? String(item.slug) : null,
        title: String(item.title ?? 'Car part'),
      }));
  }

  private async notify(
    user: { email: string | null; phone: string | null; role: string },
    query: string,
    matches: AlertMatch[],
  ): Promise<boolean> {
    if (user.role !== 'BUYER') return false;
    if (user.email && !user.email.endsWith('@guest.partsbazar360.com')) {
      await this.email.sendPartAlert(user.email, { query, matches });
      return true;
    }
    if (user.phone?.startsWith('+')) {
      await this.sms.sendPartAlertSms(user.phone, query);
      return true;
    }
    return false;
  }
}
