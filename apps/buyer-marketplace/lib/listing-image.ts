/**
 * Addresses for listing photos, sent through the nginx image proxy.
 *
 * eBay names a photo in two ways, ".../images/g/<id>/s-l500.jpg" and
 * ".../z/<id>/$_12.JPG?set_id=…", and serves both as WebP under the first
 * name. That is about 60% lighter in lists and matters most on a phone.
 */

// Same-origin nginx proxy in production; override for local dev so images
// load without the docker stack (nginx requires the url param unencoded,
// so we can't route this through a Next.js rewrite).
const IMG_PROXY_BASE = process.env.NEXT_PUBLIC_IMG_PROXY_BASE || "/img-proxy/";

/** The photos a listing can show. Sellers' SVG files are never photos. */
export function shownPhotos(urls: readonly (string | null | undefined)[] | null | undefined): string[] {
  return (urls ?? []).filter((url): url is string => Boolean(url) && !/\.svg(?:\?.*)?$/i.test(url!));
}

export type ImageSize = 140 | 300 | 500 | 1600;

/** eBay's codes for photos up to 140, 300, 500 and 1600 px in the "$_" naming. */
const EBAY_CODE = { 140: 26, 300: 35, 500: 12, 1600: 57 } as const;

/** Widths offered for the large photo on a part page. */
const LARGE_WIDTHS = [640, 800, 1200, 1600] as const;

const EBAY_ID = /^https?:\/\/i\.ebayimg\.com\/(?:.*\/z|(?:thumbs\/)?images\/g)\/([\w~-]+)\/(?:\$_\d+|s-l\d+)\.(?:jpe?g|png|webp)/i;

const proxied = (url: string) => `${IMG_PROXY_BASE}?url=${url}`;

export interface PhotoSource {
  src: string;
  srcSet?: string;
}

/** The photo in the format the seller uploaded, at the size asked for. */
export function originalPhoto(src: string, size: ImageSize): PhotoSource {
  if (!/^https?:\/\//.test(src)) return { src };
  return {
    src: proxied(
      src
        .replace(/\/s-l\d+\.(jpg|jpeg|png|webp)$/i, `/s-l${size}.$1`)
        .replace(/(i\.ebayimg\.com\/.*\/)\$_\d+\.(?=jpe?g|png|webp)/i, (_all, path: string) => `${path}$_${EBAY_CODE[size]}.`),
    ),
  };
}

/** The lighter version, or null when the photo is not on eBay. */
export function lightPhoto(src: string, size: ImageSize): PhotoSource | null {
  const id = EBAY_ID.exec(src)?.[1];
  if (!id) return null;
  const at = (width: number) => proxied(`https://i.ebayimg.com/images/g/${id}/s-l${width}.webp`);
  return {
    src: at(size),
    srcSet: size === 1600 ? LARGE_WIDTHS.map((width) => `${at(width)} ${width}w`).join(", ") : undefined,
  };
}

/**
 * The addresses to try, in order, until one loads: the lighter file, the
 * seller's own through our proxy, then straight from the seller's host, which
 * may answer a shopper's browser while refusing our server.
 */
export function photoAttempts(src: string, size: ImageSize): PhotoSource[] {
  const light = lightPhoto(src, size);
  const original = originalPhoto(src, size);
  const direct = original.src === src ? [] : [{ src }];
  return [...(light ? [light] : []), original, ...direct];
}
