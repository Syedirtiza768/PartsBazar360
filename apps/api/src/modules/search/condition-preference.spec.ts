/**
 * The remembered All / New / Used choice in the storefront header. The rules
 * are shared code; the storefront has no test runner, so they are tested here.
 */
import {
  conditionControlValue,
  decideConditionSync,
  listingScopeKey,
  mayBePartNumberQuery,
  parseConditionPreference,
  readUrlCondition,
  withConditionPreference,
} from '@repo/catalog-contracts';

const brakes = listingScopeKey('/category/brakes', {});
const search = (q: string, extra: Record<string, string> = {}) =>
  listingScopeKey('/search', { q, ...extra });

describe('parseConditionPreference', () => {
  it('accepts only New and Used', () => {
    expect(parseConditionPreference('used')).toBe('USED');
    expect(parseConditionPreference(' NEW ')).toBe('NEW');
    expect(parseConditionPreference('REMANUFACTURED')).toBeNull();
    expect(parseConditionPreference('NEW,USED')).toBeNull();
    expect(parseConditionPreference(null)).toBeNull();
    expect(parseConditionPreference('<script>')).toBeNull();
  });
});

describe('readUrlCondition', () => {
  it('tells nothing, one of the two, and anything else apart', () => {
    expect(readUrlCondition(undefined)).toEqual({ kind: 'none' });
    expect(readUrlCondition('')).toEqual({ kind: 'none' });
    expect(readUrlCondition('USED')).toEqual({ kind: 'single', value: 'USED' });
    expect(readUrlCondition('new')).toEqual({ kind: 'single', value: 'NEW' });
    expect(readUrlCondition('USED,USED')).toEqual({
      kind: 'single',
      value: 'USED',
    });
    expect(readUrlCondition('NEW,USED')).toEqual({ kind: 'custom' });
    expect(readUrlCondition('REMANUFACTURED')).toEqual({ kind: 'custom' });
  });
});

describe('listingScopeKey', () => {
  it('ignores condition, page, page size and sort', () => {
    expect(
      listingScopeKey('/search/', {
        q: 'alternator',
        condition: 'USED',
        page: '3',
        pageSize: '75',
        sort: 'price_asc',
        was: 'used alternator',
      }),
    ).toBe(search('alternator'));
  });

  it('separates different searches, filters and pages', () => {
    expect(search('alternator')).not.toBe(search('starter'));
    expect(search('alternator')).not.toBe(search('alternator', { brand: 'BOSCH' }));
    expect(listingScopeKey('/category/brakes/', {})).toBe(brakes);
    expect(listingScopeKey('/category/engine', {})).not.toBe(brakes);
  });
});

describe('mayBePartNumberQuery', () => {
  it('says yes to anything that could be a number', () => {
    for (const q of [
      '5211960481',
      '52119-60481',
      'A 212 820 01 39',
      '11 12 7 581 215',
      'oem 5211960481',
      'bosch 0124625058',
      'HK83-3C662-BB',
      '5211960481, A2128200139',
    ]) {
      expect(mayBePartNumberQuery(q)).toBe(true);
    }
  });

  it('says no to ordinary part and vehicle searches', () => {
    for (const q of [
      'alternator',
      'brake pads',
      'camry 2018 headlight',
      'bmw x5 bumper',
      'audi a6 2.8 radiator',
      'golf mk7 tail light',
      '',
    ]) {
      expect(mayBePartNumberQuery(q)).toBe(false);
    }
  });
});

describe('decideConditionSync', () => {
  const base = { scopeKey: brakes, previous: null, applicable: true };

  it('does nothing without a remembered choice', () => {
    expect(
      decideConditionSync({ ...base, preference: null, urlCondition: undefined }),
    ).toEqual({ action: 'none' });
    // Filtering one page from the filter panel does not start a preference.
    expect(
      decideConditionSync({
        ...base,
        preference: null,
        urlCondition: 'USED',
        previous: { scopeKey: brakes, urlCondition: undefined },
      }),
    ).toEqual({ action: 'none' });
  });

  it('applies the choice on arriving at a listing', () => {
    expect(
      decideConditionSync({ ...base, preference: 'USED', urlCondition: undefined }),
    ).toEqual({ action: 'apply', condition: 'USED' });
    // Arriving from a different listing is still an arrival.
    expect(
      decideConditionSync({
        ...base,
        preference: 'NEW',
        urlCondition: '',
        previous: { scopeKey: search('alternator'), urlCondition: 'NEW' },
      }),
    ).toEqual({ action: 'apply', condition: 'NEW' });
  });

  it('never applies it to a part-number search', () => {
    expect(
      decideConditionSync({
        preference: 'USED',
        urlCondition: undefined,
        scopeKey: search('5211960481'),
        previous: null,
        applicable: false,
      }),
    ).toEqual({ action: 'none' });
  });

  it('is settled once the page carries the choice', () => {
    expect(
      decideConditionSync({
        ...base,
        preference: 'USED',
        urlCondition: 'USED',
        previous: { scopeKey: brakes, urlCondition: undefined },
      }),
    ).toEqual({ action: 'none' });
  });

  it('turns the choice off when the buyer removes the filter on the page', () => {
    expect(
      decideConditionSync({
        ...base,
        preference: 'USED',
        urlCondition: undefined,
        previous: { scopeKey: brakes, urlCondition: 'USED' },
      }),
    ).toEqual({ action: 'clear' });
    // Even on a part-number search: the buyer took the filter off.
    expect(
      decideConditionSync({
        preference: 'USED',
        urlCondition: undefined,
        scopeKey: search('5211960481'),
        previous: { scopeKey: search('5211960481'), urlCondition: 'USED' },
        applicable: false,
      }),
    ).toEqual({ action: 'clear' });
  });

  it('follows a change made in the filter panel on the same listing', () => {
    expect(
      decideConditionSync({
        ...base,
        preference: 'USED',
        urlCondition: 'NEW',
        previous: { scopeKey: brakes, urlCondition: 'USED' },
      }),
    ).toEqual({ action: 'adopt', preference: 'NEW' });
    expect(
      decideConditionSync({
        ...base,
        preference: 'USED',
        urlCondition: 'NEW,USED',
        previous: { scopeKey: brakes, urlCondition: 'USED' },
      }),
    ).toEqual({ action: 'clear' });
  });

  it('leaves the choice alone when a link arrives with its own condition', () => {
    // A shared link, or "used alternator" read as the Used filter.
    expect(
      decideConditionSync({
        ...base,
        preference: 'USED',
        urlCondition: 'NEW',
        previous: null,
      }),
    ).toEqual({ action: 'none' });
    expect(
      decideConditionSync({
        ...base,
        preference: 'NEW',
        urlCondition: 'REMANUFACTURED',
        previous: { scopeKey: search('turbo'), urlCondition: 'NEW' },
      }),
    ).toEqual({ action: 'none' });
  });

  it('does not loop: paging and sorting inside a listing change nothing', () => {
    expect(
      decideConditionSync({
        ...base,
        preference: 'USED',
        urlCondition: 'USED',
        previous: { scopeKey: brakes, urlCondition: 'USED' },
      }),
    ).toEqual({ action: 'none' });
  });
});

describe('conditionControlValue', () => {
  it('shows the remembered choice away from listings', () => {
    expect(conditionControlValue({ preference: null })).toBe('ALL');
    expect(conditionControlValue({ preference: 'USED' })).toBe('USED');
  });

  it('shows what a listing is filtered by', () => {
    const on = (urlCondition: string | undefined, applicable = true) => ({
      urlCondition,
      applicable,
    });
    expect(conditionControlValue({ preference: 'USED', listing: on('NEW') })).toBe('NEW');
    expect(conditionControlValue({ preference: null, listing: on('USED') })).toBe('USED');
    expect(conditionControlValue({ preference: null, listing: on(undefined) })).toBe('ALL');
    // About to be applied.
    expect(conditionControlValue({ preference: 'USED', listing: on(undefined) })).toBe('USED');
    // A part-number search lists every condition.
    expect(
      conditionControlValue({ preference: 'USED', listing: on(undefined, false) }),
    ).toBe('ALL');
    // No position for several conditions.
    expect(
      conditionControlValue({ preference: 'USED', listing: on('NEW,USED') }),
    ).toBeNull();
  });
});

describe('withConditionPreference', () => {
  it('adds the condition to a link and leaves the rest alone', () => {
    expect(withConditionPreference('/search', 'USED')).toBe('/search?condition=USED');
    expect(withConditionPreference('/category/brakes/', 'NEW')).toBe(
      '/category/brakes/?condition=NEW',
    );
    expect(withConditionPreference('/search?q=alternator', 'USED')).toBe(
      '/search?q=alternator&condition=USED',
    );
    expect(withConditionPreference('/search?condition=NEW', 'USED')).toBe(
      '/search?condition=NEW',
    );
    expect(withConditionPreference('/search#results', 'USED')).toBe(
      '/search?condition=USED#results',
    );
    expect(withConditionPreference('/category/brakes/', null)).toBe(
      '/category/brakes/',
    );
  });
});
