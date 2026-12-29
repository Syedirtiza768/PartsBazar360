import {
  importedOrder,
  noUsablePhoto,
  readsWithoutPhoto,
} from './photo-choice.util';
import type { CoverLook } from './cover-look.util';

const looks: Record<string, Partial<CoverLook>> = {
  part: {},
  gone: { gone: true },
  diagram: { drawing: true, diagram: true },
  drawing: { drawing: true },
};

const check = (imageUrls: string[], used = true) =>
  noUsablePhoto({
    imageUrls,
    used,
    lookAt: async (url) => (looks[url] ? { url, ...looks[url] } : null),
    reviewedWeak: new Set(),
  });

describe('readsWithoutPhoto', () => {
  it('needs a brand and a number to match', () => {
    const number = { manufacturerPartNumber: '09.C894.13' };
    expect(readsWithoutPhoto({ brand: 'BREMBO', ...number })).toBe(true);
    expect(
      readsWithoutPhoto({ brand: 'Bentley', oeNumbers: ['3W0959793D'] }),
    ).toBe(true);
    expect(readsWithoutPhoto({ brand: null, ...number })).toBe(false);
    expect(readsWithoutPhoto({ brand: 'Unbranded', ...number })).toBe(false);
    expect(
      readsWithoutPhoto({ brand: 'BREMBO', manufacturerPartNumber: 'USED' }),
    ).toBe(false);
  });
});

describe('noUsablePhoto', () => {
  it('keeps a listing with a usable photo anywhere in its gallery', async () => {
    await expect(check(['part'])).resolves.toBeNull();
    await expect(check(['diagram', 'gone', 'part'])).resolves.toBeNull();
  });

  it("gives the first photo's reason when none is usable", async () => {
    await expect(check(['diagram', 'gone'])).resolves.toBe('diagram');
    await expect(check([])).resolves.toBe('no photo');
  });

  it('accepts a drawing for a new part', async () => {
    await expect(check(['drawing'], false)).resolves.toBeNull();
  });

  it('keeps a listing with a photo that could not be looked at', async () => {
    await expect(check(['diagram', 'unread'])).resolves.toBeNull();
  });
});

describe('importedOrder', () => {
  it('returns the database order for the same photos', () => {
    expect(importedOrder(['c', 'a', 'b'], 'a', ['a', 'b', 'c'])).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('only puts the first photo back when the photos differ', () => {
    expect(importedOrder(['c', 'a'], 'a', ['a', 'z'])).toEqual(['a', 'c']);
    expect(importedOrder(['c', 'a'], 'x', undefined)).toEqual(['c', 'a']);
  });
});
