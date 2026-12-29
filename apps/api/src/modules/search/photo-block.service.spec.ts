import {
  reviewPhotos,
  photoKey,
  PhotoBlockService,
} from './photo-block.service';

const banner =
  'https://i.ebayimg.com/00/s/MTA1MFgxMDUw/z/AbC-1~x/$_1.JPG?set_id=8800005007';
const photo = 'https://i.ebayimg.com/images/g/Part1/s-l1600.jpg';

describe('photoKey', () => {
  it('gives every size and style of an eBay picture one name', () => {
    expect(photoKey(banner)).toBe('ebay:AbC-1~x');
    expect(photoKey('https://i.ebayimg.com/images/g/AbC-1~x/s-l140.jpg')).toBe(
      'ebay:AbC-1~x',
    );
  });
  it('drops tracking codes from other addresses and keeps their case', () => {
    expect(photoKey('https://x.test/A.jpg?v=2')).toBe('https://x.test/A.jpg');
  });
});

describe('reviewPhotos', () => {
  const shown = (...input: Parameters<typeof reviewPhotos>) =>
    reviewPhotos(...input).shown;
  const blocked = (canonicalPartId: string, status = 'BLOCKED') => ({
    photoKey: 'ebay:AbC-1~x',
    canonicalPartId,
    status,
  });
  it('drops a banner everywhere', () => {
    expect(shown('p1', [banner, photo], [blocked('')])).toEqual([
      photo,
    ]);
  });
  it('drops another brand only on the part it is wrong for', () => {
    expect(shown('p1', [banner], [blocked('p1')])).toEqual([]);
    expect(shown('p2', [banner], [blocked('p1')])).toEqual([banner]);
  });
  it('keeps a donor-car photo on show, and names it', () => {
    expect(
      reviewPhotos('p1', [banner, photo], [blocked('', 'DONOR_CAR')]),
    ).toEqual({ shown: [banner, photo], donorCar: [banner] });
    expect(
      reviewPhotos(
        'p1',
        [banner],
        [blocked('', 'DONOR_CAR'), blocked('p1', 'ALLOWED')],
      ).donorCar,
    ).toEqual([]);
  });
  it('lets staff allow one listing a photo that is blocked everywhere', () => {
    expect(
      shown('p1', [banner], [blocked(''), blocked('p1', 'ALLOWED')]),
    ).toEqual([banner]);
  });
});

describe('PhotoBlockService', () => {
  it('keeps the photos when the list cannot be read', async () => {
    const service = new PhotoBlockService({
      photoBlock: { findMany: jest.fn().mockRejectedValue(new Error('down')) },
    } as any);
    jest.spyOn((service as any).logger, 'error').mockImplementation();
    expect(await service.visible('p1', [photo])).toEqual([photo]);
  });
  it('asks nothing for a listing without photos', async () => {
    const findMany = jest.fn();
    const service = new PhotoBlockService({ photoBlock: { findMany } } as any);
    expect(await service.visible('p1', null)).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });
});
