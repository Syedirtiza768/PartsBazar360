import { choosePhoto, withFront } from './photo-choice.util';
import type { CoverLook } from './cover-look.util';

const looks: Record<string, Partial<CoverLook>> = {
  part: {},
  other: {},
  car: {},
  gone: { gone: true },
  diagram: { drawing: true, diagram: true },
  drawing: { drawing: true },
};

const choose = (imageUrls: string[], used = true) =>
  choosePhoto({
    imageUrls,
    used,
    lookAt: async (url) => (looks[url] ? { url, ...looks[url] } : null),
    isShared: (url) => url === 'car',
    reviewedWeak: new Set(),
  });

describe('choosePhoto', () => {
  it('keeps a good first photo', async () => {
    await expect(choose(['part', 'other'])).resolves.toEqual({});
  });

  it('brings a part photo from anywhere in the gallery to the front', async () => {
    await expect(choose(['diagram', 'gone', 'drawing', 'part'])).resolves.toEqual(
      { front: 'part' },
    );
  });

  it('prefers a photo of its own to a shared one', async () => {
    await expect(choose(['diagram', 'car', 'part'])).resolves.toEqual({
      front: 'part',
    });
    await expect(choose(['car', 'part'])).resolves.toEqual({ front: 'part' });
  });

  it('never hides a listing for a shared photo', async () => {
    await expect(choose(['car', 'diagram'])).resolves.toEqual({});
    await expect(choose(['diagram', 'car'])).resolves.toEqual({ front: 'car' });
  });

  it('is unusable only when no photo shows the part', async () => {
    await expect(choose(['diagram', 'gone'])).resolves.toEqual({
      unusable: 'diagram',
    });
    await expect(choose([])).resolves.toEqual({ unusable: 'no photo' });
  });

  it('accepts a drawing for a new part', async () => {
    await expect(choose(['drawing'], false)).resolves.toEqual({});
  });

  it('keeps a listing with a photo that could not be looked at', async () => {
    await expect(choose(['diagram', 'unread'])).resolves.toEqual({});
    await expect(choose(['unread'])).resolves.toEqual({});
  });

  it('moves the chosen photo first', () => {
    expect(withFront(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
    expect(withFront(['a'], 'x')).toEqual(['a']);
  });
});
