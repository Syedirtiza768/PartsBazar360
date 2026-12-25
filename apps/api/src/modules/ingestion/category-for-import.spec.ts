import {
  categoryForImport,
  categoryUpdateForImport,
} from './listing-parser.util';
import { resolvePartClassKey } from '../checkout/part-class-weights';

describe('categoryForImport', () => {
  it('files a listing under the part its title names, with the group', () => {
    expect(
      categoryForImport('2016-2018 Cadillac CT6 Rear Pillar Trim A075144'),
    ).toEqual({ category: 'Interior', categoryGroup: 'Interior' });
    expect(categoryForImport('NAPA Brake Pads AD-7318B New Replacement')).toEqual(
      { category: 'Brake Pads', categoryGroup: 'Brakes' },
    );
  });

  it('keeps a feed category the storefront already uses', () => {
    expect(categoryForImport('Unnamed item 4711', 'Brake Pads')).toEqual({
      category: 'Brake Pads',
      categoryGroup: 'Brakes',
    });
  });

  it('reads the title when the feed category is a supplier word', () => {
    expect(
      categoryForImport(
        'FEBEST Rear Crossmember Bushing TAB-310',
        'Suspension and Steering',
      ),
    ).toEqual({ category: 'Suspension', categoryGroup: 'Suspension' });
  });

  it('leaves the group empty when nothing names the part', () => {
    expect(categoryForImport('Bentley Support Bracket 4W0821230')).toEqual({
      category: 'General',
      categoryGroup: null,
    });
    expect(categoryForImport('LEMFORDER 4276401', 'Suspension and Steering')).toEqual(
      { category: 'Suspension and Steering', categoryGroup: null },
    );
  });
});

describe('categoryUpdateForImport', () => {
  const incoming = { category: 'Brake Pads', categoryGroup: 'Brakes' };

  it('fills a part that has no real group', () => {
    expect(
      categoryUpdateForImport({ category: 'General', categoryGroup: null }, incoming),
    ).toEqual(incoming);
    expect(
      categoryUpdateForImport({ category: 'Brakes', categoryGroup: 'General' }, incoming),
    ).toEqual(incoming);
  });

  it('never overrules a part that is already placed', () => {
    expect(
      categoryUpdateForImport(
        { category: 'Brake Calipers', categoryGroup: 'Brakes' },
        incoming,
      ),
    ).toEqual({ category: 'Brake Calipers', categoryGroup: 'Brakes' });
  });

  it('keeps both columns when staff locked the category', () => {
    expect(
      categoryUpdateForImport(
        { category: 'General', categoryGroup: null, feedLockedFields: ['category'] },
        incoming,
      ),
    ).toEqual({ category: 'General', categoryGroup: null });
  });

  it('keeps the stored category when the import has no group to offer', () => {
    expect(
      categoryUpdateForImport(
        { category: 'Body', categoryGroup: null },
        { category: 'General', categoryGroup: null },
      ),
    ).toEqual({ category: 'Body', categoryGroup: null });
  });
});

describe('weight class for a specific category', () => {
  it('falls back to the class of the group the category belongs to', () => {
    const title = 'Unnamed item 4711';
    expect(resolvePartClassKey({ title, category: 'Brake Pads' })).toBe(
      resolvePartClassKey({ title, category: 'Brakes' }),
    );
    expect(resolvePartClassKey({ title, category: 'Brakes' })).not.toBe(
      resolvePartClassKey({ title, category: 'Nothing we use' }),
    );
  });
});
