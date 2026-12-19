/**
 * Every case here is a query that failed on the live storefront on 2026-12-10
 * (docs/audits/SEARCH_NAV_AUDIT_AND_PLAN_2026-12-10.md, finding F4), or a
 * descriptive query that must NOT be mistaken for a part-number lookup.
 */
import {
  analyseBrowseIdentifiers,
  separatorInsensitivePattern,
} from './browse-identifiers.util';

describe('analyseBrowseIdentifiers', () => {
  it.each([
    ['5211960481'],
    ['52119-60481'],
    ['52119 60481'],
    ['OEM 5211960481'],
    ['part no: 52119-60481'],
  ])('reads %p as the single number 5211960481', (query) => {
    const result = analyseBrowseIdentifiers(query);
    expect(result.partNumbers).toEqual(['5211960481']);
    expect(result.identifierOnly).toBe(true);
  });

  it('joins a spaced Mercedes number and probes it without the A prefix', () => {
    const result = analyseBrowseIdentifiers('a 212 820 01 39');
    expect(result.partNumbers).toEqual(['A2128200139']);
    expect(result.probes).toContain('2128200139');
    expect(result.identifierOnly).toBe(true);
  });

  it('probes the A-prefixed form when the buyer types the bare ten digits', () => {
    const result = analyseBrowseIdentifiers('2128200139');
    expect(result.probes).toEqual(
      expect.arrayContaining(['2128200139', 'A2128200139']),
    );
  });

  it('normalises a dashed alphanumeric number', () => {
    expect(analyseBrowseIdentifiers('HK83-3C662-BB').partNumbers).toEqual([
      'HK833C662BB',
    ]);
    expect(analyseBrowseIdentifiers('50810-SDA-E01').partNumbers).toEqual([
      '50810SDAE01',
    ]);
  });

  it('finds the number inside a descriptive query without calling it identifier-only', () => {
    const result = analyseBrowseIdentifiers('toyota 5211960481 bumper');
    expect(result.partNumbers).toEqual(['5211960481']);
    expect(result.identifierOnly).toBe(false);
  });

  it('treats a pasted list as separate numbers', () => {
    const result = analyseBrowseIdentifiers('5211960481, A2128200139');
    expect(result.partNumbers).toEqual(['5211960481', 'A2128200139']);
    expect(result.identifierOnly).toBe(true);
  });

  it('keeps a number that does not exist as identifier-only so it is never relaxed', () => {
    const result = analyseBrowseIdentifiers('ZZ99-000-XX1');
    expect(result.partNumbers).toEqual(['ZZ99000XX1']);
    expect(result.identifierOnly).toBe(true);
  });

  it.each([
    ['front bumper bmw x5 2015'],
    ['mercedes w222 headlight'],
    ['lexus lx570 grille'],
    ['bmw 320i alternator'],
    ['rav4'],
    ['golf mk7 tail light'],
    ['engine oil 5w30'],
    ['alternator'],
    [''],
  ])('does not treat %p as a part-number lookup', (query) => {
    expect(analyseBrowseIdentifiers(query).identifierOnly).toBe(false);
  });

  it('does not read a chassis code or model as a part number', () => {
    expect(analyseBrowseIdentifiers('w222 headlight').partNumbers).toEqual([]);
    expect(analyseBrowseIdentifiers('f-150 tailgate').partNumbers).toEqual([]);
  });
});

describe('separatorInsensitivePattern', () => {
  it('allows separators between every character', () => {
    const pattern = separatorInsensitivePattern('521190K510');
    expect(pattern).not.toBeNull();
    // Lucene and JavaScript agree on this subset of syntax, so the same
    // pattern can be checked here against the stored forms it must match.
    const re = new RegExp(`^${pattern}$`, 'i');
    expect(re.test('52119-0K510')).toBe(true);
    expect(re.test('52119 0k510')).toBe(true);
    expect(re.test('521190K510')).toBe(true);
    expect(re.test('52119-0K511')).toBe(false);
    expect(re.test('X52119-0K510')).toBe(false);
  });

  it('skips values too short to be distinctive', () => {
    expect(separatorInsensitivePattern('LX570')).toBeNull();
    expect(separatorInsensitivePattern('')).toBeNull();
  });
});
