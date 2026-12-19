/**
 * The shared wording rules for a part's brand and number
 * (@repo/catalog-contracts part-identity). Tested here because this app has
 * the test runner; the buyer storefront renders the result.
 */
import {
  isVehicleMakeName,
  partIdentityKind,
  partIdentityLabels,
} from '@repo/catalog-contracts';

describe('isVehicleMakeName', () => {
  it('recognises vehicle manufacturers however they are written', () => {
    for (const name of [
      'Toyota',
      'TOYOTA',
      'Mercedes-Benz',
      'MERCEDES BENZ',
      'Mercedes',
      'Škoda',
      'Land Rover',
      'Range Rover',
      'VW',
      'Volkswagen Group',
      'Rolls-Royce',
      'BMW',
    ])
      expect(isVehicleMakeName(name)).toBe(true);
  });

  it('does not take a parts brand for a vehicle manufacturer', () => {
    for (const name of [
      'BOSCH',
      'FEBEST',
      'MEYLE',
      'LEMFORDER',
      'ASIMCO',
      'BLUE PRINT',
      'BREMBO',
      'NAPA',
      'A-PREMIUM',
      'AFTERMARKET PRODUCTS',
      'BMW 320I', // a model in the brand column is not a clean make
      '1623703186',
      '',
      null,
      undefined,
    ])
      expect(isVehicleMakeName(name)).toBe(false);
  });
});

describe('partIdentityLabels', () => {
  it('says "Genuine" only for a genuine part from a vehicle manufacturer', () => {
    expect(partIdentityLabels('GENUINE_OEM', 'Audi')).toEqual({
      kind: 'genuine',
      brand: 'Genuine make',
      brandLong: 'Genuine vehicle make',
      number: 'OEM no.',
      numberLong: 'OEM part number',
    });
    // Live data has GENUINE_OEM rows with brand BOSCH and BREMBO.
    expect(partIdentityLabels('GENUINE_OEM', 'BOSCH')).toMatchObject({
      kind: 'plain',
      brand: 'Brand',
      number: 'Part no.',
    });
  });

  it('says "Original make" only for a used part from a vehicle manufacturer', () => {
    expect(partIdentityLabels('SALVAGE_OEM', 'Toyota')).toMatchObject({
      kind: 'original',
      brand: 'Original make',
      number: 'OEM no.',
      numberLong: 'OEM part number',
    });
    // "Original make: ASIMCO" was shown on new aftermarket parts typed as used.
    expect(partIdentityLabels('SALVAGE_OEM', 'ASIMCO')).toMatchObject({
      kind: 'plain',
      brand: 'Brand',
      brandLong: 'Brand',
      number: 'Part no.',
      numberLong: 'Part number',
    });
  });

  it('keeps the wording of the part type when no brand contradicts it', () => {
    // About a third of used listings carry no brand at all. Their part type
    // still says used genuine, and nothing on the listing says otherwise.
    for (const brand of [null, undefined, '', 'UNBRANDED', 'Does Not Apply', 'OEM'])
      expect(partIdentityLabels('SALVAGE_OEM', brand)).toMatchObject({
        kind: 'original',
        number: 'OEM no.',
      });
    expect(partIdentityKind('GENUINE_OEM', '')).toBe('genuine');
    // A model name or a number in the brand column is not a vehicle make.
    expect(partIdentityKind('SALVAGE_OEM', 'GMC ACADIA')).toBe('plain');
    expect(partIdentityKind('SALVAGE_OEM', '1623703186')).toBe('plain');
  });

  it('never claims genuine or OEM for an unclassified part', () => {
    // The card used to show "Genuine make: BOSCH" and "OEM no." here.
    expect(partIdentityLabels('UNCLASSIFIED', 'BOSCH')).toMatchObject({
      kind: 'plain',
      brand: 'Brand',
      number: 'Part no.',
    });
    // Even when the brand is a vehicle manufacturer: the type is not known.
    expect(partIdentityKind('UNCLASSIFIED', 'BMW')).toBe('plain');
    expect(partIdentityKind(undefined, 'BMW')).toBe('plain');
    expect(partIdentityKind(null, null)).toBe('plain');
  });

  it('labels an aftermarket part as a brand with its own number', () => {
    expect(partIdentityLabels('AFTERMARKET', 'FEBEST')).toEqual({
      kind: 'aftermarket',
      brand: 'Brand',
      brandLong: 'Aftermarket brand',
      number: 'Brand part no.',
      numberLong: 'Brand part number',
    });
    // An aftermarket listing whose brand column holds the vehicle make is
    // still aftermarket: the part type decides.
    expect(partIdentityKind('AFTERMARKET', 'Toyota')).toBe('aftermarket');
  });

  it('stays neutral for the other part types', () => {
    for (const type of [
      'REMANUFACTURED',
      'REFURBISHED',
      'OEM_EQUIVALENT',
      'PERFORMANCE',
      'UNIVERSAL',
    ])
      expect(partIdentityKind(type, 'Toyota')).toBe('plain');
  });
});
