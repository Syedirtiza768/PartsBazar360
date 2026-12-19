/**
 * Reading a condition word out of a buyer search
 * (@repo/catalog-contracts query-condition). Tested here because this app has
 * the test runner; the buyer storefront applies the result.
 */
import { readConditionFromQuery } from '@repo/catalog-contracts';

describe('readConditionFromQuery', () => {
  it('reads "used" and "new" as the condition and removes the word', () => {
    expect(readConditionFromQuery('used alternator')).toEqual({
      condition: 'USED',
      words: 'used',
      query: 'alternator',
    });
    expect(readConditionFromQuery('new alternator')).toEqual({
      condition: 'NEW',
      words: 'new',
      query: 'alternator',
    });
    expect(readConditionFromQuery('Alternator BMW Used')).toEqual({
      condition: 'USED',
      words: 'used',
      query: 'Alternator BMW',
    });
  });

  it('reads the longer phrase whole', () => {
    expect(readConditionFromQuery('second hand engine bmw')).toEqual({
      condition: 'USED',
      words: 'second hand',
      query: 'engine bmw',
    });
    expect(readConditionFromQuery('brand new shock absorber')).toEqual({
      condition: 'NEW',
      words: 'brand new',
      query: 'shock absorber',
    });
    expect(readConditionFromQuery('secondhand gearbox')?.condition).toBe('USED');
  });

  it('reads remanufactured and refurbished words', () => {
    expect(readConditionFromQuery('reman alternator')?.condition).toBe(
      'REMANUFACTURED',
    );
    expect(readConditionFromQuery('rebuilt gearbox audi')?.condition).toBe(
      'REMANUFACTURED',
    );
    expect(readConditionFromQuery('refurbished ecu')?.condition).toBe(
      'REFURBISHED',
    );
    expect(readConditionFromQuery('reconditioned turbo')?.query).toBe('turbo');
  });

  it('keeps the rest of the search exactly as typed', () => {
    expect(readConditionFromQuery('used 52119-60481')?.query).toBe(
      '52119-60481',
    );
    expect(readConditionFromQuery('new brake pads toyota camry 2020')?.query).toBe(
      'brake pads toyota camry 2020',
    );
    expect(readConditionFromQuery('alternator, used')?.query).toBe('alternator,');
  });

  it('leaves "new" alone where it is part of a name or describes the model', () => {
    for (const q of [
      'vw new beetle headlight',
      'new holland filter',
      'chrysler new yorker grille',
      'new shape corolla bumper',
      'new model patrol grille',
      'like new alternator',
    ])
      expect(readConditionFromQuery(q)).toBeNull();
  });

  it('leaves "used" alone where it describes what a part is for', () => {
    expect(readConditionFromQuery('bolt used for bumper')).toBeNull();
    expect(readConditionFromQuery('sensor used in audi a6')).toBeNull();
  });

  it('does not choose when a search names two conditions', () => {
    expect(readConditionFromQuery('new or used alternator')).toBeNull();
    expect(readConditionFromQuery('used new headlight')).toBeNull();
  });

  it('reads the same condition named twice', () => {
    expect(readConditionFromQuery('used second hand alternator')).toEqual({
      condition: 'USED',
      words: 'used, second hand',
      query: 'alternator',
    });
  });

  it('leaves a search with no condition word, or nothing else in it, alone', () => {
    for (const q of [
      'alternator',
      'bmw x5 bumper',
      'used',
      'new',
      'brand new',
      'used -',
      '',
      'renewed alternator', // "new" inside a word
      'unused alternator',
      'newton bolt',
    ])
      expect(readConditionFromQuery(q)).toBeNull();
  });

  it('ignores very long input', () => {
    expect(
      readConditionFromQuery(`used ${'word '.repeat(20)}alternator`),
    ).toBeNull();
  });
});
