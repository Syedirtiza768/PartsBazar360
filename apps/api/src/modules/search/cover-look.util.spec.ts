import sharp from 'sharp';
import { coverAddress, lookAtCover, readPicture } from './cover-look.util';

/** A white picture with one black square covering `share` of it. */
const picture = (share: number) => {
  const side = Math.round(200 * Math.sqrt(share));
  return sharp({
    create: { width: 200, height: 200, channels: 3, background: '#fff' },
  })
    .composite(
      side
        ? [
            {
              input: {
                create: {
                  width: side,
                  height: side,
                  channels: 3,
                  background: '#000',
                },
              },
              left: 0,
              top: 0,
            },
          ]
        : [],
    )
    .png()
    .toBuffer();
};

describe('readPicture', () => {
  it('tells a drawing or a blank from a part on a white background', async () => {
    expect((await readPicture(await picture(0))).drawing).toBe(true);
    expect((await readPicture(await picture(0.01))).drawing).toBe(true);
    expect((await readPicture(await picture(0.2))).drawing).toBe(false);
  });

  it('gives the same picture the same hash however it was saved', async () => {
    const png = await picture(0.2);
    const jpeg = await sharp(png).jpeg().toBuffer();
    expect((await readPicture(jpeg)).hash).toBe((await readPicture(png)).hash);
  });
});

describe('lookAtCover', () => {
  const answer = (status: number) =>
    jest.fn().mockResolvedValue({
      status,
      ok: status < 300,
      headers: new Headers({ 'content-type': 'text/html' }),
    }) as unknown as typeof fetch;

  it('does not count a supplier refusing our server as missing', async () => {
    await expect(
      lookAtCover(
        'https://supplier.test/a.jpg',
        'https://shop.test',
        answer(403),
      ),
    ).resolves.toBeNull();
  });

  it('reads a photo sent as plain binary', async () => {
    const bytes = await picture(0.2);
    const fetcher = jest.fn().mockResolvedValue({
      status: 200,
      ok: true,
      headers: new Headers({ 'content-type': 'binary/octet-stream' }),
      arrayBuffer: async () => bytes,
    }) as unknown as typeof fetch;
    await expect(
      lookAtCover('/a.jpg', 'https://shop.test', fetcher),
    ).resolves.toMatchObject({ url: '/a.jpg', drawing: false });
  });

  it('counts a missing photo, not a passing failure', async () => {
    const look = (status: number) =>
      lookAtCover('/a.jpg', 'https://shop.test', answer(status));
    await expect(look(404)).resolves.toEqual({ url: '/a.jpg', gone: true });
    await expect(look(403)).resolves.toEqual({ url: '/a.jpg', gone: true });
    await expect(look(200)).resolves.toEqual({ url: '/a.jpg', gone: true });
    await expect(look(503)).resolves.toBeNull();
  });

  it('asks eBay for its small copy and other hosts through the proxy', () => {
    expect(
      coverAddress(
        'https://i.ebayimg.com/00/z/x/$_57.JPG',
        'https://shop.test',
      ),
    ).toBe('https://i.ebayimg.com/00/z/x/$_26.JPG');
    expect(coverAddress('https://cdn.test/a.jpg', 'https://shop.test/')).toBe(
      'https://shop.test/img-proxy/?url=https://cdn.test/a.jpg',
    );
  });
});

describe('readPicture on a catalogue diagram', () => {
  it('knows the red footer line', async () => {
    const red = {
      create: { width: 60, height: 8, channels: 3, background: '#d00' },
    } as const;
    const page = await sharp({
      create: { width: 200, height: 200, channels: 3, background: '#fff' },
    })
      .composite([{ input: red, left: 4, top: 188 }])
      .png()
      .toBuffer();
    expect((await readPicture(page)).diagram).toBe(true);
    expect((await readPicture(await picture(0.01))).diagram).toBe(false);
  });
});
