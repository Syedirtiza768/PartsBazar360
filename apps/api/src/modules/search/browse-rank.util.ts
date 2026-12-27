/**
 * The order a buyer sees when they have not chosen one ("Recommended").
 *
 * Nearly every listing has a photo, so "has a photo" ranks nothing. Two values
 * are computed over the whole catalogue instead (grade-browse-rank.cli.ts):
 *
 * - `coverGrade`: 0 when the first photo does not show this part in particular.
 *   A photo found on many listings is usually a shot of the donor car, a blank
 *   or a stock card. A missing photo, a drawing or page of text on a used part,
 *   and a copy of a much-repeated picture are read from the pictures
 *   (cover-look.util.ts).
 *   A reviewed list covers ones found by eye.
 * - `browseSlot`: the listing's turn within its source, which goes round its
 *   categories, newest first. Ordering by it takes one listing from each source
 *   in rotation, so a single import cannot fill the first pages.
 *
 * Neither hides a listing, and neither applies to a sort the buyer picked.
 */
import type { CoverLook } from './cover-look.util';

export const COVER_WEAK = 0;
export const COVER_OK = 1;

/** A photo used by this many listings no longer identifies any one of them. */
export const DEFAULT_SHARED_PHOTO_LIMIT = 20;

export interface RankInput {
  id: string;
  imageUrls?: string[] | null;
  createdAt?: string | null;
  categoryGroup?: string | null;
  offers?: Array<{
    sourceTag?: string | null;
    condition?: string | null;
  }> | null;
  coverLook?: CoverLook | null;
}

export interface BrowseRank {
  coverGrade: number;
  browseSlot: number;
}

export function rankListings(
  listings: RankInput[],
  opts: { sharedLimit?: number; weakCovers?: ReadonlySet<string> } = {},
): Map<string, BrowseRank> {
  const sharedLimit = opts.sharedLimit ?? DEFAULT_SHARED_PHOTO_LIMIT;

  // Count listings per photo at any position: a car shot that leads only a few
  // galleries but appears in hundreds is still a car shot.
  const listingsPerPhoto = new Map<string, number>();
  for (const listing of listings) {
    for (const url of new Set(listing.imageUrls ?? [])) {
      listingsPerPhoto.set(url, (listingsPerPhoto.get(url) ?? 0) + 1);
    }
  }

  /** What was seen of the current cover; a look at an old one says nothing. */
  const lookOf = (listing: RankInput) =>
    listing.coverLook?.url === listing.imageUrls?.[0]
      ? listing.coverLook
      : null;

  // The same picture held as separate copies, so it has many addresses.
  const coversPerPicture = new Map<string, number>();
  for (const listing of listings) {
    const hash = lookOf(listing)?.hash;
    if (hash) coversPerPicture.set(hash, (coversPerPicture.get(hash) ?? 0) + 1);
  }

  const gradeOf = (listing: RankInput): number => {
    const cover = listing.imageUrls?.[0];
    if (!cover || opts.weakCovers?.has(cover)) return COVER_WEAK;
    const look = lookOf(listing);
    if (look?.gone || look?.diagram) return COVER_WEAK;
    // A drawing cannot show a used part. A new part is often sold under a
    // catalogue picture, and a slender one on white reads like a drawing.
    const used = listing.offers?.some((offer) => offer.condition === 'USED');
    if (look?.drawing && used) return COVER_WEAK;
    if (look?.hash && coversPerPicture.get(look.hash)! >= sharedLimit)
      return COVER_WEAK;
    return (listingsPerPhoto.get(cover) ?? 0) >= sharedLimit
      ? COVER_WEAK
      : COVER_OK;
  };

  const newestFirst = [...listings].sort(
    (a, b) =>
      String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')) ||
      a.id.localeCompare(b.id),
  );

  // Sources take turns, and each source spends its turns on its categories in
  // rotation. Weak covers take turns among themselves, so they do not use up
  // the earlier turns of the good ones beside them.
  const categoryTurns = new Map<string, number>();
  const queued = newestFirst.map((listing) => {
    const coverGrade = gradeOf(listing);
    const source = JSON.stringify([
      coverGrade,
      listing.offers?.[0]?.sourceTag ?? '',
    ]);
    const category = source + (listing.categoryGroup ?? '');
    const categoryTurn = categoryTurns.get(category) ?? 0;
    categoryTurns.set(category, categoryTurn + 1);
    return { id: listing.id, coverGrade, source, categoryTurn };
  });
  // The sort is stable, so the newest still leads within a category turn.
  queued.sort((a, b) => a.categoryTurn - b.categoryTurn);

  const sourceTurns = new Map<string, number>();
  const ranks = new Map<string, BrowseRank>();
  for (const { id, coverGrade, source } of queued) {
    const browseSlot = sourceTurns.get(source) ?? 0;
    sourceTurns.set(source, browseSlot + 1);
    ranks.set(id, { coverGrade, browseSlot });
  }
  return ranks;
}
