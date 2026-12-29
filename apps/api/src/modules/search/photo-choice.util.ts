/**
 * Whether a listing has any photo a buyer can use. It has none only when every
 * photo was looked at and none can show the part: a photo that could not be
 * looked at keeps the listing shown. Photos are never reordered: these rules
 * cannot tell a picture of the part from a picture of the donor car.
 */
import { isMeaningfulBrand, usablePartNumber } from '@repo/catalog-contracts';
import type { CoverLook } from './cover-look.util';

/** Why this photo cannot show the part, or null when nothing says so. */
export function unusableReason(
  url: string,
  look: CoverLook | null,
  used: boolean,
  reviewedWeak: ReadonlySet<string>,
): string | null {
  if (reviewedWeak.has(url)) return 'flagged by eye';
  if (look?.gone) return 'missing';
  if (look?.diagram) return 'diagram';
  // A new part is often sold under a catalogue drawing.
  if (look?.drawing && used) return 'drawing or text on a used part';
  return null;
}

/** Why no photo of the listing is usable, or null when one may be. */
export async function noUsablePhoto(opts: {
  imageUrls: string[];
  used: boolean;
  lookAt: (url: string) => Promise<CoverLook | null>;
  reviewedWeak: ReadonlySet<string>;
}): Promise<string | null> {
  const { imageUrls, used, lookAt, reviewedWeak } = opts;
  // An SVG is a placeholder, and buyer lists drop it.
  const photos = imageUrls.filter((url) => !/\.svg(?:\?.*)?$/i.test(url));
  let first: string | null = null;
  for (const url of photos) {
    const reason = unusableReason(url, await lookAt(url), used, reviewedWeak);
    if (!reason) return null;
    first ??= reason;
  }
  return first ?? 'no photo';
}

/**
 * Whether a listing can be shown as text when no photo of it can: the buyer
 * needs a brand and a number to match. Without both it stays hidden.
 */
export function readsWithoutPhoto(listing: {
  brand?: string | null;
  manufacturerPartNumber?: string | null;
  oeNumbers?: string[] | null;
}): boolean {
  return (
    isMeaningfulBrand(listing.brand) &&
    [listing.manufacturerPartNumber, ...(listing.oeNumbers ?? [])].some(
      (number) => Boolean(number && usablePartNumber(number)),
    )
  );
}

/**
 * The order the listing was imported in, for a document an earlier run
 * reordered. `imported` is the database's list; when it no longer holds the
 * same photos, only the first one is put back.
 */
export function importedOrder(
  indexed: string[],
  originalCover: string,
  imported: string[] | undefined,
): string[] {
  const same =
    imported?.length === indexed.length &&
    JSON.stringify([...imported].sort()) ===
      JSON.stringify([...indexed].sort());
  if (same) return imported;
  if (!indexed.includes(originalCover)) return indexed;
  return [originalCover, ...indexed.filter((url) => url !== originalCover)];
}
