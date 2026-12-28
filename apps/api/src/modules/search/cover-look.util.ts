/**
 * Looks at cover photos, without any outside model. Three things can be read
 * from a picture itself:
 *
 * - it is not there (the buyer sees a broken image);
 * - it is a drawing or a page of text (an exploded diagram, a vehicle data
 *   sheet, a blank), which is nearly all white with almost nothing solid;
 * - it is the same picture as another listing's, even when each listing holds
 *   its own copy, as a donor car or an advertising card does.
 */
import sharp from 'sharp';

export interface CoverLook {
  /** The address looked at, so a changed cover is looked at again. */
  url: string;
  gone?: boolean;
  drawing?: boolean;
  /** A drawing with a parts catalogue's red footer line: never a photograph. */
  diagram?: boolean;
  /** 256-bit difference hash. Equal pictures give equal hashes. */
  hash?: string;
}

/** A pixel this light in every channel is page background. */
const PAPER = 235;
/** A pixel darker than this in every channel is solid. */
const SOLID = 160;
/** On the sample measured 2026-12-27: drawings had ≤ 0.013 solid, parts ≥ 0.049. */
const DRAWING_MIN_PAPER = 0.8;
const DRAWING_MAX_SOLID = 0.03;
/** Footer diagrams measured 0.04 to 0.29 red in that corner; photos, none. */
const FOOTER_MIN_RED = 0.03;
/** A step in brightness smaller than this is compression noise, not detail. */
const NOISE = 8;

export async function readPicture(
  bytes: Buffer,
): Promise<{ drawing: boolean; diagram: boolean; hash: string }> {
  const flat = await sharp(bytes).flatten({ background: '#fff' }).toBuffer();

  const { data, info } = await sharp(flat)
    .resize(140, 140, { fit: 'inside' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let paper = 0;
  let solid = 0;
  // "Fits Components: 8" is set in red along the bottom left.
  let footer = 0;
  let footerRed = 0;
  for (let at = 0; at < data.length; at += info.channels) {
    const pixel = data.subarray(at, at + 3);
    if (Math.min(...pixel) >= PAPER) paper++;
    if (Math.max(...pixel) < SOLID) solid++;
    const x = (at / info.channels) % info.width;
    const y = Math.floor(at / info.channels / info.width);
    if (y >= Math.floor(info.height * 0.8) && x < info.width * 0.4) {
      footer++;
      const [red, green, blue] = pixel;
      if (red - green > 50 && red - blue > 50) footerRed++;
    }
  }
  const pixels = info.width * info.height;

  const small = await sharp(flat)
    .resize(17, 16, { fit: 'fill' })
    .toColourspace('b-w')
    .raw()
    .toBuffer();
  let bits = '';
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 16; col++) {
      bits +=
        small[row * 17 + col] - small[row * 17 + col + 1] > NOISE ? '1' : '0';
    }
  }

  const drawing =
    paper / pixels >= DRAWING_MIN_PAPER && solid / pixels < DRAWING_MAX_SOLID;
  return {
    drawing,
    diagram: drawing && footerRed / footer > FOOTER_MIN_RED,
    hash: BigInt(`0b${bits}`).toString(16),
  };
}

/** Answers that mean the photo is not there. A timeout or 5xx may pass. */
const GONE = new Set([404, 410]);

/**
 * A 403 from a supplier only says our server is refused: the storefront then
 * loads the photo straight from the supplier. From our own storage it means the
 * file is not there.
 */
const OWN_STORAGE =
  /^(\/|https?:\/\/solarrisebackupbucket(-\d+)?\.s3\.amazonaws\.com\/)/i;

/**
 * Where to fetch a cover from. eBay serves a small copy itself. Everything else
 * is asked for the way the buyer's browser asks: through the site's image proxy.
 */
export function coverAddress(url: string, site: string): string {
  const base = site.replace(/\/+$/, '');
  if (url.startsWith('/')) return `${base}${url}`;
  if (/^https?:\/\/i\.ebayimg\.com\//i.test(url)) {
    return url
      .replace(/\/s-l\d+\./i, '/s-l140.')
      .replace(/\/\$_\d+\./, '/$_26.');
  }
  return `${base}/img-proxy/?url=${url}`;
}

/** `null` when nothing could be learned just now. */
export async function lookAtCover(
  url: string,
  site: string,
  fetcher: typeof fetch = fetch,
): Promise<CoverLook | null> {
  try {
    const response = await fetcher(coverAddress(url, site), {
      signal: AbortSignal.timeout(20_000),
    });
    if (GONE.has(response.status)) return { url, gone: true };
    if (response.status === 403 && OWN_STORAGE.test(url)) {
      return { url, gone: true };
    }
    if (!response.ok) return null;
    const type = response.headers.get('content-type') ?? '';
    // A page where a photo should be. Some hosts send real photos as plain
    // binary, so anything else is read before it is judged.
    if (type.startsWith('text')) return { url, gone: true };
    return {
      url,
      ...(await readPicture(Buffer.from(await response.arrayBuffer()))),
    };
  } catch {
    // Unreachable, or a format that cannot be read: not proof of anything.
    return null;
  }
}
