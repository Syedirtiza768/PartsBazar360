import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';

/** Why a photo may not show. A banner is wrong everywhere; a brand, on one part. */
export type PhotoBlockReason =
  | 'BANNER'
  | 'OTHER_BRAND'
  | 'OTHER_SHOP'
  | 'LOGO_ONLY'
  | 'BLANK'
  | 'CATALOGUE_PAGE'
  | 'WRONG_PART'
  | 'MISSING';

/** `canonicalPartId` of a rule that holds on every listing. */
export const EVERY_PART = '';

/**
 * One name for a photo, whatever size or tracking code its address carries.
 * eBay's two address styles share the picture's own id.
 */
export function photoKey(url: string): string {
  const ebay = /ebayimg\.com\/.*\/(?:z|g)\/([^/]+)\//i.exec(url);
  if (ebay) return `ebay:${ebay[1]}`;
  return url.trim().replace(/[?#].*$/, '');
}

type Rule = { photoKey: string; canonicalPartId: string; status: string };

/** The photos left after the rules. A rule for this part beats one for every part. */
export function allowedPhotos(
  partId: string,
  urls: string[],
  rules: Rule[],
): string[] {
  const everywhere = new Map<string, string>();
  const here = new Map<string, string>();
  for (const rule of rules) {
    if (rule.canonicalPartId === EVERY_PART)
      everywhere.set(rule.photoKey, rule.status);
    else if (rule.canonicalPartId === partId)
      here.set(rule.photoKey, rule.status);
  }
  return urls.filter((url) => {
    const key = photoKey(url);
    return (here.get(key) ?? everywhere.get(key)) !== 'BLOCKED';
  });
}

/**
 * Photos that may not be shown: another brand's mark, another shop's
 * watermark, an advertising banner. The addresses stay on the part, so a
 * decision can be taken back; only what buyers are served is filtered.
 */
@Injectable()
export class PhotoBlockService {
  private readonly logger = new Logger(PhotoBlockService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** The photos of one part a buyer may see, in the order given. */
  async visible(
    partId: string,
    urls: string[] | null | undefined,
  ): Promise<string[]> {
    const all = (urls ?? []).filter(Boolean);
    if (!all.length) return all;
    try {
      const rules = await this.prisma.photoBlock.findMany({
        where: {
          photoKey: { in: [...new Set(all.map(photoKey))] },
          canonicalPartId: { in: [EVERY_PART, partId] },
        },
        select: { photoKey: true, canonicalPartId: true, status: true },
      });
      return rules.length ? allowedPhotos(partId, all, rules) : all;
    } catch (error) {
      // A listing keeps its photos rather than losing them all to an outage.
      this.logger.error(`Could not read PhotoBlock: ${error}`);
      return all;
    }
  }
}
