import {
  correctedDescription,
  parseFixes,
  unchanged,
} from './catalogue-fix.util';

describe('correctedDescription', () => {
  const text =
    'Brand: STELLOX. Condition: Used. Salvaged OEM part. Supplied by Superior Auto Parts.';

  it('replaces only the used-part sentence', () => {
    expect(correctedDescription(text, 'AFTERMARKET')).toBe(
      'Brand: STELLOX. Condition: New. Aftermarket part. Supplied by Superior Auto Parts.',
    );
  });
  it('makes no origin claim when the origin is not known', () => {
    expect(correctedDescription(text, 'UNCLASSIFIED')).toBe(
      'Brand: STELLOX. Condition: New. Supplied by Superior Auto Parts.',
    );
  });
  it('leaves other text alone', () => {
    expect(
      correctedDescription('Used in many cars.', 'AFTERMARKET'),
    ).toBeNull();
    expect(correctedDescription(null, 'AFTERMARKET')).toBeNull();
  });
});

describe('unchanged', () => {
  it('notices a value edited since the review', () => {
    expect(unchanged({ condition: 'USED' }, { condition: 'USED' })).toBe(true);
    expect(unchanged({ condition: 'NEW' }, { condition: 'USED' })).toBe(false);
  });
});

describe('parseFixes', () => {
  it('refuses a file with a malformed line', () => {
    expect(() => parseFixes('{"kind":"photo","partId":"p1"}\n')).toThrow(
      'Line 1',
    );
  });
  it('reads one fix a line', () => {
    const line =
      '{"kind":"photo","partId":"p1","photoUrl":"https://x.test/a.jpg","reason":"WRONG_PART","detail":"shows a hood"}';
    expect(parseFixes(`${line}\n\n${line}\n`)).toHaveLength(2);
  });
});
