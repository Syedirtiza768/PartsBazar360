import { COVER_OK, COVER_WEAK, rankListings } from './browse-rank.util';

const listing = (
  id: string,
  imageUrls: string[],
  extra: { createdAt?: string; source?: string; group?: string } = {},
) => ({
  id,
  imageUrls,
  createdAt: extra.createdAt ?? '2026-01-01',
  categoryGroup: extra.group ?? 'Brakes',
  offers: [{ sourceTag: extra.source ?? 'A' }],
});

describe('rankListings', () => {
  it('marks a cover weak once enough listings carry that photo, at any position', () => {
    const ranks = rankListings(
      [
        listing('a', ['car.jpg', 'a.jpg']),
        listing('b', ['b.jpg', 'car.jpg']),
        listing('c', ['c.jpg', 'car.jpg']),
      ],
      { sharedLimit: 3 },
    );
    expect(ranks.get('a')?.coverGrade).toBe(COVER_WEAK);
    expect(ranks.get('b')?.coverGrade).toBe(COVER_OK);
  });

  it('counts a photo repeated inside one gallery once', () => {
    const ranks = rankListings([listing('a', ['x.jpg', 'x.jpg', 'x.jpg'])], {
      sharedLimit: 2,
    });
    expect(ranks.get('a')?.coverGrade).toBe(COVER_OK);
  });

  it('marks a missing or reviewed cover weak', () => {
    const ranks = rankListings(
      [listing('none', []), listing('seen', ['card.jpg'])],
      { weakCovers: new Set(['card.jpg']) },
    );
    expect(ranks.get('none')?.coverGrade).toBe(COVER_WEAK);
    expect(ranks.get('seen')?.coverGrade).toBe(COVER_WEAK);
  });

  it('gives each source its turns, going round its categories', () => {
    const ranks = rankListings([
      listing('old', ['1.jpg'], { createdAt: '2026-01-01' }),
      listing('new', ['2.jpg'], { createdAt: '2026-02-01' }),
      listing('other', ['3.jpg'], { source: 'B', createdAt: '2025-01-01' }),
      listing('body', ['4.jpg'], { group: 'Body', createdAt: '2025-01-01' }),
      listing('weak', [], { createdAt: '2026-03-01' }),
    ]);
    // Source A: the newest of each category, then the second of Brakes.
    expect(ranks.get('new')?.browseSlot).toBe(0);
    expect(ranks.get('body')?.browseSlot).toBe(1);
    expect(ranks.get('old')?.browseSlot).toBe(2);
    expect(ranks.get('other')?.browseSlot).toBe(0);
    expect(ranks.get('weak')?.browseSlot).toBe(0);
  });
});

describe('rankListings with what was seen of the covers', () => {
  const seen = (
    id: string,
    look: object,
    url = `${id}.jpg`,
    condition = 'USED',
  ) => ({
    ...listing(id, [`${id}.jpg`]),
    offers: [{ sourceTag: 'A', condition }],
    coverLook: { url, ...look },
  });

  it('marks gone, drawn and repeated pictures weak', () => {
    const ranks = rankListings(
      [
        seen('gone', { gone: true }),
        seen('drawing', { drawing: true, hash: '1' }),
        seen('car1', { hash: 'f' }),
        seen('car2', { hash: 'f' }),
        seen('part', { hash: 'a' }),
      ],
      { sharedLimit: 2 },
    );
    const grades = ['gone', 'drawing', 'car1', 'car2', 'part'].map(
      (id) => ranks.get(id)?.coverGrade,
    );
    expect(grades).toEqual([0, 0, 0, 0, COVER_OK]);
  });

  it('keeps a drawing-like picture of a new part', () => {
    const ranks = rankListings([
      seen('rod', { drawing: true }, 'rod.jpg', 'NEW'),
    ]);
    expect(ranks.get('rod')?.coverGrade).toBe(COVER_OK);
  });

  it('ignores a look at a cover the listing no longer has', () => {
    const ranks = rankListings([seen('a', { gone: true }, 'old.jpg')]);
    expect(ranks.get('a')?.coverGrade).toBe(COVER_OK);
  });
});
