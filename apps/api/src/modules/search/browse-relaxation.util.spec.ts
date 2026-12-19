import {
  applyCorrections,
  dropVariants,
  isNumericTerm,
  knownWordsCarryTheQuery,
  pickCorrections,
  queryTerms,
  rankAlternatives,
  SpellingOption,
} from './browse-relaxation.util';

const options = (entries: Record<string, Array<[string, number, number]>>) =>
  new Map<string, SpellingOption[]>(
    Object.entries(entries).map(([term, list]) => [
      term,
      list.map(([text, freq, score]) => ({ text, freq, score })),
    ]),
  );

describe('queryTerms', () => {
  it('splits like the index does and drops filler words and repeats', () => {
    expect(queryTerms('Front bumper for 2018 Audi Q7')).toEqual([
      'front',
      'bumper',
      '2018',
      'audi',
      'q7',
    ]);
    expect(queryTerms('brake-pad, BRAKE pad')).toEqual(['brake', 'pad']);
    expect(queryTerms('  ')).toEqual([]);
  });

  it('keeps Arabic words whole', () => {
    expect(queryTerms('فحمات كامري')).toEqual(['فحمات', 'كامري']);
  });

  it('analyses at most eight terms', () => {
    expect(queryTerms('a1 b2 c3 d4 e5 f6 g7 h8 i9 j10')).toHaveLength(8);
  });
});

describe('isNumericTerm', () => {
  it('is true only for digits', () => {
    expect(isNumericTerm('2018')).toBe(true);
    expect(isNumericTerm('15')).toBe(true);
    expect(isNumericTerm('w222')).toBe(false);
    expect(isNumericTerm('q7')).toBe(false);
  });
});

describe('pickCorrections', () => {
  it('fixes a word the catalogue does not know when a near spelling is common', () => {
    // Live values from 2026-12-10.
    const corrections = pickCorrections(
      ['hedlight', 'toyota'],
      new Map([
        ['hedlight', 0],
        ['toyota', 1549],
      ]),
      options({
        hedlight: [
          ['headlight', 1078, 0.88],
          ['headlights', 12, 0.75],
          ['height', 191, 0.67],
        ],
      }),
    );
    expect(corrections).toEqual([{ from: 'hedlight', to: 'headlight' }]);
    expect(applyCorrections(['hedlight', 'toyota'], corrections)).toBe(
      'headlight toyota',
    );
  });

  it('fixes a spelling that exists only as a seller typo', () => {
    // "mercedez" is in one listing; "mercedes" is in 8,445.
    expect(
      pickCorrections(
        ['mercedez', 'headlight'],
        new Map([
          ['mercedez', 1],
          ['headlight', 1081],
        ]),
        options({ mercedez: [['mercedes', 8445, 0.88]] }),
      ),
    ).toEqual([{ from: 'mercedez', to: 'mercedes' }]);
  });

  it('leaves a word alone when the suggestion is weak or uncommon', () => {
    const counts = new Map([
      ['chiron', 0],
      ['kamri', 0],
      ['flux', 0],
    ]);
    expect(
      pickCorrections(
        ['chiron', 'kamri', 'flux'],
        counts,
        options({
          chiron: [['charbon', 1, 0.67]], // weak and rare
          kamri: [['kombi', 4, 0.6]], // weak
          flux: [['fluf', 2, 0.75]], // close but rare
        }),
      ),
    ).toEqual([]);
  });

  it('never rewrites a word the catalogue uses, a short word or a number', () => {
    expect(
      pickCorrections(
        ['pad', 'second', '2018', 'bar'],
        new Map([
          ['pad', 2368],
          ['second', 9],
          ['2018', 0],
          ['bar', 0],
        ]),
        options({
          pad: [['pads', 5000, 0.9]],
          second: [['seconds', 5000, 0.9]],
          '2018': [['2019', 4019, 0.75]],
          bar: [['car', 71, 0.8]],
        }),
      ),
    ).toEqual([]);
  });

  it('takes the next option when the first is the word itself', () => {
    expect(
      pickCorrections(
        ['radiater'],
        new Map([['radiater', 0]]),
        options({
          radiater: [
            ['radiater', 0, 1],
            ['radiator', 1291, 0.88],
          ],
        }),
      ),
    ).toEqual([{ from: 'radiater', to: 'radiator' }]);
  });
});

describe('dropVariants', () => {
  it('lists every query one word shorter, order kept', () => {
    expect(dropVariants(['land', 'cruiser', 'headlight'], 1)).toEqual([
      { query: 'land cruiser', dropped: ['headlight'] },
      { query: 'land headlight', dropped: ['cruiser'] },
      { query: 'cruiser headlight', dropped: ['land'] },
    ]);
  });

  it('lists every query two words shorter and the single words', () => {
    const terms = ['second', 'hand', 'engine', 'bmw'];
    expect(dropVariants(terms, 2).map((v) => v.query)).toEqual([
      'second hand',
      'second engine',
      'second bmw',
      'hand engine',
      'hand bmw',
      'engine bmw',
    ]);
    expect(dropVariants(terms, 3).map((v) => v.query)).toEqual(terms);
  });

  it('returns nothing when it would drop every word', () => {
    expect(dropVariants(['bumper'], 1)).toEqual([]);
    expect(dropVariants(['a1', 'b2'], 0)).toEqual([]);
  });
});

describe('knownWordsCarryTheQuery', () => {
  it('is true when most words are known', () => {
    expect(
      knownWordsCarryTheQuery(
        ['tesla', 'cybertruck', 'windshield'],
        ['cybertruck'],
      ),
    ).toBe(true);
  });

  it('is false when unknown words are half or more', () => {
    expect(
      knownWordsCarryTheQuery(
        ['bugatti', 'chiron', 'turbo'],
        ['bugatti', 'chiron'],
      ),
    ).toBe(false);
    expect(knownWordsCarryTheQuery(['hedlight', 'toyota'], ['hedlight'])).toBe(
      false,
    );
  });

  it('does not let a number tip the balance', () => {
    // "15" and "case" are known, "iphone" is not: one word each way.
    expect(knownWordsCarryTheQuery(['iphone', '15', 'case'], ['iphone'])).toBe(
      false,
    );
  });
});

describe('rankAlternatives', () => {
  it('offers giving up a year first, then the search that finds most', () => {
    // Live counts for "camry 2019 radiator".
    expect(
      rankAlternatives([
        { query: '2019 radiator', dropped: ['camry'], total: 55 },
        { query: 'camry radiator', dropped: ['2019'], total: 10 },
        { query: 'camry 2019', dropped: ['radiator'], total: 14 },
      ]).map((a) => a.query),
    ).toEqual(['camry radiator', '2019 radiator', 'camry 2019']);
  });

  it('leaves out searches with no results and keeps three', () => {
    const ranked = rankAlternatives([
      { query: 'cruiser headlight', dropped: ['land'], total: 0 },
      { query: 'land headlight', dropped: ['cruiser'], total: 46 },
      { query: 'land cruiser', dropped: ['headlight'], total: 73 },
      { query: 'a b', dropped: ['c'], total: 5 },
      { query: 'd e', dropped: ['f'], total: 4 },
    ]);
    expect(ranked.map((a) => a.query)).toEqual([
      'land cruiser',
      'land headlight',
      'a b',
    ]);
  });

  it('prefers the search that drops fewer words', () => {
    expect(
      rankAlternatives([
        { query: 'bmw', dropped: ['second', 'hand', 'engine'], total: 9659 },
        { query: 'engine bmw', dropped: ['second', 'hand'], total: 300 },
      ]).map((a) => a.query),
    ).toEqual(['engine bmw', 'bmw']);
  });

  it('never offers a bare number as a search', () => {
    expect(
      rankAlternatives([
        { query: 'case', dropped: ['iphone', '15'], total: 280 },
        { query: '15', dropped: ['iphone', 'case'], total: 207 },
        { query: '2018 2019', dropped: ['x'], total: 50 },
      ]).map((a) => a.query),
    ).toEqual(['case']);
  });

  it('does not repeat a search', () => {
    expect(
      rankAlternatives([
        { query: 'toyota', dropped: ['hedlight'], total: 1549 },
        { query: 'toyota', dropped: ['hedlight'], total: 1549 },
      ]),
    ).toHaveLength(1);
  });
});
