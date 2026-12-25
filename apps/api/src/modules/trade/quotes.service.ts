import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomInt } from 'crypto';
import { PrismaService } from '../../prisma.service';
import { OpenSearchService } from '../search/opensearch.service';

/** Lines in one quote, the same as the parts-list form accepts. */
export const QUOTE_LINES_MAX = 50;
/** Quotes one buyer may keep. */
const QUOTES_PER_BUYER = 200;
const MATCH_AT_ONCE = 5;

export interface QuoteLineInput {
  text?: unknown;
  quantity?: unknown;
}

export interface QuoteInput {
  lines?: unknown;
  reference?: unknown;
  vehicle?: unknown;
  country?: unknown;
  note?: unknown;
}

const clean = (value: unknown, max: number): string | null => {
  const text =
    typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return text || null;
};

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** "Q-261225-7KQ4": the day it was made and four characters that are easy to read aloud. */
export function quoteNumber(now = new Date()): string {
  const day = now.toISOString().slice(2, 10).replace(/-/g, '');
  const tail = Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `Q-${day}-${tail}`;
}

/**
 * A buyer's parts list, kept as a quote.
 *
 * The workshop form already checked each line in the browser and then sent
 * the whole list as one support message. A quote keeps the list on the
 * account, with the listing found for each line, so it can be opened again,
 * ordered from in one step and repeated next month.
 *
 * The match is made here, not taken from the browser, and by the same rule
 * the form shows: the search's first result, unless the search had to loosen
 * the words to find it. The price kept is what the listing said that day.
 * It is a record, not a promise: the quote page and the cart read the live
 * price and stock.
 */
@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly search: OpenSearchService,
  ) {}

  async list(userId: string) {
    const quotes = await this.prisma.quote.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: QUOTES_PER_BUYER,
      include: { lines: { select: { canonicalPartId: true } } },
    });
    return quotes.map(({ lines, ...quote }) => ({
      ...quote,
      lineCount: lines.length,
      matchedCount: lines.filter((line) => line.canonicalPartId).length,
    }));
  }

  async get(userId: string, id: string) {
    const quote = await this.prisma.quote.findFirst({
      where: { id, userId },
      include: { lines: { orderBy: { position: 'asc' } } },
    });
    if (!quote) throw new NotFoundException('Quote not found');
    return quote;
  }

  async create(userId: string, input: QuoteInput) {
    const lines = (Array.isArray(input.lines) ? (input.lines as QuoteLineInput[]) : [])
      .map((line) => ({
        text: clean(line?.text, 160),
        quantity: Math.min(999, Math.max(1, Math.floor(Number(line?.quantity)) || 1)),
      }))
      .filter((line): line is { text: string; quantity: number } => Boolean(line.text));
    if (!lines.length) throw new BadRequestException('Add at least one part');
    if (lines.length > QUOTE_LINES_MAX) {
      throw new BadRequestException(`One quote holds ${QUOTE_LINES_MAX} parts`);
    }
    const held = await this.prisma.quote.count({ where: { userId } });
    if (held >= QUOTES_PER_BUYER) {
      throw new BadRequestException('Remove an old quote to add another');
    }

    const matched: Array<Awaited<ReturnType<QuotesService['match']>>> = [];
    for (let i = 0; i < lines.length; i += MATCH_AT_ONCE) {
      matched.push(
        ...(await Promise.all(
          lines.slice(i, i + MATCH_AT_ONCE).map((line) => this.match(line.text)),
        )),
      );
    }

    return this.prisma.quote.create({
      data: {
        number: quoteNumber(),
        userId,
        reference: clean(input.reference, 80),
        vehicle: clean(input.vehicle, 120),
        country: clean(input.country, 60),
        note: clean(input.note, 500),
        lines: {
          create: lines.map((line, position) => ({
            position,
            text: line.text,
            quantity: line.quantity,
            ...matched[position],
          })),
        },
      },
      include: { lines: { orderBy: { position: 'asc' } } },
    });
  }

  async remove(userId: string, id: string) {
    const removed = await this.prisma.quote.deleteMany({ where: { id, userId } });
    if (!removed.count) throw new NotFoundException('Quote not found');
    return { removed: true };
  }

  /** The listing for one line, or nothing. A failed search is "nothing", not an error. */
  private async match(text: string): Promise<{
    canonicalPartId: string | null;
    matchedTitle: string | null;
    unitPrice: number | null;
    currency: string | null;
  }> {
    const none = { canonicalPartId: null, matchedTitle: null, unitPrice: null, currency: null };
    if (text.length < 3) return none;
    try {
      const found = await this.search.browseParts({ q: text, limit: 1 });
      const part = (found.items as any[])[0];
      if (!part || found.relaxed || found.searchFailed) return none;
      const offer = (Array.isArray(part.offers) ? part.offers : []).find(
        (entry: any) => entry?.inStock !== false,
      );
      return {
        canonicalPartId: String(part.id),
        matchedTitle: clean(part.title, 200),
        unitPrice: Number.isFinite(Number(offer?.price)) ? Number(offer.price) : null,
        currency: offer?.currency ? String(offer.currency).toUpperCase() : null,
      };
    } catch {
      return none;
    }
  }
}
