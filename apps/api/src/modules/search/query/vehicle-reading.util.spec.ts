/**
 * Reading a vehicle out of a search. The cases are the vehicle-plus-part
 * queries of the 2026-12-10 audit, and the words that must NOT be read.
 */
import {
  VehicleLexicon,
  readVehicleQuery,
  vehicleKey,
} from './vehicle-reading.util';

const cfg = (
  id: string,
  startYear: number | null,
  endYear: number | null = startYear,
) => ({
  id,
  startYear,
  endYear,
});

const lexicon = new VehicleLexicon([
  {
    name: 'Toyota',
    models: [
      {
        name: 'Camry',
        configurations: [
          cfg('camry-2018', 2018, 2020),
          cfg('camry-2012', 2012, 2014),
        ],
      },
      { name: 'Land Cruiser', configurations: [cfg('lc-2016', 2016, 2021)] },
      {
        name: 'Land Cruiser Prado',
        configurations: [cfg('prado-2010', 2010, 2015)],
      },
      { name: 'Blade', configurations: [cfg('blade-2008', 2008)] },
      { name: 'Crown', configurations: [cfg('crown-2015', 2015)] },
    ],
  },
  {
    name: 'Mercedes-Benz',
    models: [
      {
        name: 'S-Class',
        configurations: [cfg('s-2015', 2015), cfg('s-2008', 2008)],
      },
      {
        name: 'S550',
        configurations: [cfg('s550-2016', 2016), cfg('s550-2010', 2010)],
      },
      { name: 'SL500', configurations: [cfg('sl500-2015', 2015)] },
      {
        name: 'C-Class',
        configurations: [cfg('c-2016', 2016, 2018), cfg('c-2010', 2010)],
      },
      {
        name: 'C200',
        configurations: [cfg('c200-2017', 2017), cfg('c200-2009', 2009)],
      },
      { name: 'C300', configurations: [cfg('c300-2018', 2018)] },
      { name: 'E350', configurations: [cfg('e350-2012', 2012)] },
    ],
  },
  {
    name: 'Ford',
    models: [{ name: 'E-350', configurations: [cfg('ford-e350', 2005)] }],
  },
  {
    name: 'BMW',
    models: [
      { name: '5 Series', configurations: [cfg('5-2012', 2012)] },
      {
        name: '528i',
        configurations: [cfg('528i-2013', 2013), cfg('528i-2000', 2000)],
      },
      { name: '328i', configurations: [cfg('328i-2013', 2013)] },
    ],
  },
  {
    name: 'Lexus',
    models: [
      { name: 'IS', configurations: [cfg('is-2014', 2014)] },
      { name: 'IS250', configurations: [cfg('is250-2010', 2010)] },
      { name: 'LX570', configurations: [cfg('lx570-2016', 2016)] },
    ],
  },
  {
    name: 'Nissan',
    models: [
      { name: 'Sunny', configurations: [cfg('sunny-2015', 2015)] },
      { name: 'Leaf', configurations: [cfg('leaf-2015', 2015)] },
    ],
  },
  {
    name: 'Volkswagen',
    models: [
      {
        name: 'Golf',
        configurations: [cfg('golf-2015', 2015), cfg('golf-2011', 2011)],
      },
      { name: 'Jetta', configurations: [cfg('jetta-2012', 2012)] },
    ],
  },
  {
    name: 'Land Rover',
    models: [
      { name: 'Range Rover', configurations: [cfg('rr-2014', 2014)] },
      { name: 'Range Rover Sport', configurations: [cfg('rrs-2016', 2016)] },
    ],
  },
]);

const read = (q: string) => readVehicleQuery(q, lexicon, 2026);
const fitments = (scope: any): string[] => {
  const found: string[] = [];
  JSON.stringify(scope, (key, value) => {
    if (key === 'fitments' && Array.isArray(value)) found.push(...value);
    return value;
  });
  return found;
};
const text = (value: unknown) => JSON.stringify(value);

describe('vehicleKey', () => {
  it('ignores case, spaces and hyphens', () => {
    expect(vehicleKey('S-Class')).toBe('sclass');
    expect(vehicleKey('s class')).toBe('sclass');
    expect(vehicleKey('Land Cruiser')).toBe('landcruiser');
  });
});

describe('readVehicleQuery: what is read', () => {
  it('reads make and model and leaves the part', () => {
    const r = read('toyota land cruiser headlight left')!;
    expect(r.make).toBe('Toyota');
    expect(r.model).toBe('Land Cruiser');
    expect(r.text).toBe('headlight left');
    expect(r.label).toBe('Toyota Land Cruiser');
    expect(r.words).toEqual(['toyota', 'land cruiser']);
    expect(fitments(r.scope.filter)).toEqual(['lc-2016']);
    expect(r.makeOnly?.query).toBe('toyota headlight left');
  });

  it('reads "prado" as the Land Cruiser Prado', () => {
    const r = read('toyota prado bumper')!;
    expect(r.label).toBe('Toyota Land Cruiser Prado');
    expect(fitments(r.scope.filter)).toEqual(['prado-2010']);
    // A title that just says "Prado" still counts.
    expect(text(r.scope.filter)).toContain('"query":"prado"');
  });

  it('prefers the longer model name', () => {
    const r = read('toyota land cruiser prado bumper')!;
    expect(r.model).toBe('Land Cruiser Prado');
    expect(fitments(r.scope.filter)).toEqual(['prado-2010']);
  });

  it('reads a model without its make when the name is distinctive', () => {
    const r = read('camry 2019 radiator')!;
    expect(r.make).toBe('Toyota');
    expect(r.model).toBe('Camry');
    expect(r.year).toBe(2019);
    expect(r.text).toBe('radiator');
  });

  it('keeps a typed year as a preference, not a filter', () => {
    const r = read('camry 2019 radiator')!;
    expect(r.yearIsPreference).toBe(true);
    // Every Camry configuration stays in scope.
    expect(fitments(r.scope.filter).sort()).toEqual([
      'camry-2012',
      'camry-2018',
    ]);
    // The 2019 configuration and a title saying 2019 are only ranked first.
    expect(fitments(r.scope.boosts)).toEqual(['camry-2018']);
    expect(text(r.scope.boosts)).toContain('"title":"2019"');
    // A preference is a fixed weight: it cannot be outscored by a wordier title.
    expect(text(r.scope.boosts)).toContain('constant_score');
  });

  it('reads a chassis code as its model line and generation years', () => {
    const r = read('mercedes w222 headlight')!;
    expect(r.make).toBe('Mercedes-Benz');
    expect(r.model).toBe('S-Class');
    expect(r.chassis).toBe('W222');
    expect(r.label).toBe('Mercedes-Benz S-Class (W222)');
    expect(r.text).toBe('headlight');
    // S-Class and its S-designations, 2013 to 2020 only. Not the SL500.
    expect(fitments(r.scope.filter).sort()).toEqual(['s-2015', 's550-2016']);
    expect(text(r.scope.filter)).toContain('"query":"w222"');
    // A title that only names the model counts with the make, a year in the
    // generation and no year before it. 2013 is the W221's last year.
    const titleYears: string[][] = [];
    JSON.stringify(r.scope.filter, (key, value) => {
      if (key === 'title' && Array.isArray(value)) titleYears.push(value);
      return value;
    });
    const [within, earlier] = titleYears;
    expect(within).toEqual([
      '2014',
      '2015',
      '2016',
      '2017',
      '2018',
      '2019',
      '2020',
    ]);
    expect(earlier).toContain('2013');
    expect(earlier).not.toContain('2014');
    expect(text(r.scope.filter)).toContain('must_not');
    expect(r.yearIsPreference).toBe(false);
  });

  it('reads a chassis code typed without the make', () => {
    const r = read('w205 control arm')!;
    expect(r.make).toBe('Mercedes-Benz');
    expect(r.model).toBe('C-Class');
    expect(fitments(r.scope.filter).sort()).toEqual([
      'c-2016',
      'c200-2017',
      'c300-2018',
    ]);
  });

  it('searches the whole line when a designation comes with its chassis code', () => {
    const r = read('mercedes c200 w205 control arm')!;
    expect(r.label).toBe('Mercedes-Benz C200 (W205)');
    expect(r.text).toBe('control arm');
    expect(fitments(r.scope.filter).sort()).toEqual([
      'c-2016',
      'c200-2017',
      'c300-2018',
    ]);
    // The typed designation only orders the results.
    expect(text(r.scope.boosts)).toContain('"title":"c200"');
  });

  it('reads a designation on its own as that model only', () => {
    const r = read('mercedes c200 control arm')!;
    expect(r.model).toBe('C200');
    expect(fitments(r.scope.filter).sort()).toEqual(['c200-2009', 'c200-2017']);
  });

  it('reads a spaced designation ("is 250")', () => {
    const r = read('lexus is 250 headlight')!;
    expect(r.model).toBe('IS250');
    expect(r.text).toBe('headlight');
    expect(fitments(r.scope.filter)).toEqual(['is250-2010']);
    expect(text(r.scope.filter)).toContain('"query":"is 250"');
  });

  it('reads a designation without the make when one make only uses it', () => {
    expect(read('lx570 bumper')!.label).toBe('Lexus LX570');
    expect(read('c200 control arm')!.make).toBe('Mercedes-Benz');
    // E350 is a Mercedes and a Ford van: not read without the make.
    expect(read('e350 water pump')).toBeNull();
  });

  it('expands a model line to its designations', () => {
    const bmw = read('bmw f10 gear selector')!;
    expect(bmw.label).toBe('BMW 5 Series (F10)');
    // 5 Series and 5xx designations in 2009 to 2017. Not the 2000 528i, not the 328i.
    expect(fitments(bmw.scope.filter).sort()).toEqual(['5-2012', '528i-2013']);
    const lexus = read('lexus is headlight')!;
    expect(fitments(lexus.scope.filter).sort()).toEqual([
      'is-2014',
      'is250-2010',
    ]);
  });

  it('reads a make alone as a make scope', () => {
    const r = read('brembo brake disc bmw')!;
    expect(r.make).toBe('BMW');
    expect(r.model).toBeUndefined();
    expect(r.text).toBe('brembo brake disc');
    expect(r.label).toBe('BMW');
    expect(text(r.scope.filter)).toContain('makes.keyword');
    expect(r.makeOnly).toBeUndefined();
  });

  it('lets a word about origin order the results instead of requiring it in the title', () => {
    const r = read('oem bmw water pump')!;
    expect(r.text).toBe('water pump');
    expect(r.preferredWords).toEqual(['oem']);
    expect(text(r.scope.boosts)).toContain('"title":"oem"');
    expect(text(r.scope.filter)).not.toContain('oem');
    const genuine = read('genuine toyota camry oil filter')!;
    expect(genuine.text).toBe('oil filter');
    expect(genuine.preferredWords).toEqual(['genuine']);
    // The make-wide fallback keeps the same preference.
    expect(text(genuine.makeOnly?.scope.boosts)).toContain('"title":"genuine"');
    // Nothing but the origin word left: not a part, so nothing is read.
    expect(read('genuine toyota')).toBeNull();
    // No such word: none listed.
    expect(read('toyota camry oil filter')!.preferredWords).toEqual([]);
  });

  it('drops joining words from the part text', () => {
    expect(read('brake pads for toyota camry')!.text).toBe('brake pads');
    expect(read('door handle for nissan sunny')!.text).toBe('door handle');
  });

  it('works from the reviewed vocabulary when the catalogue is not loaded', () => {
    const r = readVehicleQuery(
      'nissan sunny door handle',
      new VehicleLexicon(),
      2026,
    )!;
    expect(r.label).toBe('Nissan Sunny');
    expect(r.text).toBe('door handle');
    expect(fitments(r.scope.filter)).toEqual([]);
    expect(text(r.scope.filter)).toContain('"query":"sunny"');
  });

  it('reads "range rover" as the make and its model', () => {
    const r = read('wing mirror range rover')!;
    expect(r.label).toBe('Land Rover Range Rover');
    expect(r.text).toBe('wing mirror');
    expect(fitments(r.scope.filter)).toEqual(['rr-2014']);
    // The longer model still wins.
    expect(read('range rover sport bumper')!.model).toBe('Range Rover Sport');
  });

  it("uses a chassis code's years only for its own model", () => {
    // MK7 is a Golf generation: 2015 to 2021.
    expect(fitments(read('golf mk7 tail light')!.scope.filter)).toEqual([
      'golf-2015',
    ]);
    // Beside another model the code is only looked for in titles.
    const jetta = read('jetta mk6 tail light')!;
    expect(jetta.label).toBe('Volkswagen Jetta (MK6)');
    expect(fitments(jetta.scope.filter)).toEqual(['jetta-2012']);
    expect(text(jetta.scope.filter)).not.toContain('must_not');
  });

  it('requires the make beside a short or ordinary-word model name', () => {
    const golf = read('golf mk7 tail light')!;
    expect(golf.label).toBe('Volkswagen Golf (MK7)');
    // "golf" in a title counts only for a Volkswagen listing.
    expect(text(golf.scope.filter)).toContain('makes.keyword');
  });
});

describe('readVehicleQuery: what is left alone', () => {
  it.each([
    ['alternator'],
    ['brake pads'],
    ['toyota'],
    ['toyota camry'],
    ['toyota camry 2018'],
    ['spark plug'],
    ['leaf spring'],
    ['pilot bearing'],
    ['battery charger'],
    ['m5 bolt'],
    ['ls engine'],
    ['is 250'],
    ['5211960481'],
    ['iphone 15 case'],
  ])('%s', (q) => {
    expect(read(q)).toBeNull();
  });

  it('leaves a search with a part number in it alone', () => {
    expect(read('toyota 5211960481 bumper')).toBeNull();
    expect(read('bmw 34116797602 brake disc')).toBeNull();
  });

  it('does not read a part word as a model', () => {
    // "Blade" is a Toyota model, but here it is a wiper blade.
    const r = read('toyota wiper blade')!;
    expect(r.model).toBeUndefined();
    expect(r.text).toBe('wiper blade');
    // Directly after the make it is the model.
    expect(read('toyota crown headlight')!.model).toBe('Crown');
    // "leaf spring" is a part even with the make typed.
    const leaf = read('nissan leaf spring')!;
    expect(leaf.model).toBeUndefined();
    expect(leaf.text).toBe('leaf spring');
  });

  it('keeps a year with a make alone as a search word', () => {
    const r = read('toyota 2019 radiator')!;
    expect(r.year).toBeUndefined();
    expect(r.text).toBe('2019 radiator');
  });

  it('ignores a chassis code that belongs to another make', () => {
    const r = read('toyota w222 headlight')!;
    expect(r.make).toBe('Toyota');
    expect(r.chassis).toBeUndefined();
    expect(r.text).toBe('w222 headlight');
  });
});
