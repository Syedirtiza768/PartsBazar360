/**
 * Which photo a listing leads with, and whether it has one a buyer can use at
 * all. A listing is unusable only when every photo was looked at and none
 * shows a part: a photo that could not be looked at keeps the listing shown.
 */
import type { CoverLook } from './cover-look.util';

export interface PhotoChoice {
  /** A later photo to put first, because the first one is weak. */
  front?: string;
  /** Why no photo of the listing is usable. */
  unusable?: string;
}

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

export async function choosePhoto(opts: {
  imageUrls: string[];
  used: boolean;
  lookAt: (url: string) => Promise<CoverLook | null>;
  /** On so many listings that it shows the donor car or a card, not the part. */
  isShared: (url: string) => boolean;
  reviewedWeak: ReadonlySet<string>;
}): Promise<PhotoChoice> {
  const { imageUrls, used, lookAt, isShared, reviewedWeak } = opts;
  // An SVG is a placeholder, and buyer lists drop it.
  const [first, ...rest] = imageUrls.filter(
    (url) => !/\.svg(?:\?.*)?$/i.test(url),
  );
  if (!first) return { unusable: 'no photo' };

  const reason = unusableReason(first, await lookAt(first), used, reviewedWeak);
  if (!reason && !isShared(first)) return {};

  let shared: string | undefined;
  let unread = false;
  for (const url of rest) {
    const look = await lookAt(url);
    if (!look) {
      unread = true;
      continue;
    }
    if (unusableReason(url, look, used, reviewedWeak)) continue;
    if (!isShared(url)) return { front: url };
    shared ??= url;
  }
  if (!reason) return {};
  if (shared) return { front: shared };
  return unread ? {} : { unusable: reason };
}

/** The listing's photos with `front` first. */
export function withFront(imageUrls: string[], front?: string | null): string[] {
  if (!front || !imageUrls.includes(front)) return imageUrls;
  return [front, ...imageUrls.filter((url) => url !== front)];
}
