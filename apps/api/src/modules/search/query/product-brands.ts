/**
 * Product brands a buyer may type into the search.
 *
 * This is a reviewed list, not the catalogue's brand field. On 2026-12-12 that
 * field held 426 values for the parts buyers can see, and most are not usable
 * as they stand: vehicle makes ("Audi" 7,977), placeholders ("UNBRANDED",
 * "DOES NOT APPLY"), part names ("ENGINE", "FLOOR", "TRANSMISSION"), whole
 * listing titles, and several spellings of one brand ("LEMFORDER" 1,421,
 * "LEMFÖRDER" 3, "LEMFOERDER" 1). 25,229 visible parts have no brand at all.
 *
 * A brand is listed here when it makes parts (it is not a vehicle make: those
 * are read as the vehicle), its name is not also a part name, an ordinary word
 * or a vehicle model, and it is either in the catalogue or one buyers commonly
 * ask for. Left out on purpose:
 *
 *  - Continental: also a Bentley and a Lincoln model, in 675 listing titles.
 *  - Cooper, MAN, Alpine, Omega, Polaris: makes or models.
 *  - Borg, GK, CON, NK, ABS and other two- and three-letter values that could
 *    not be confirmed as a brand.
 *  - Schnieder (589 parts), Topdrive and Maxpart: the listings under them name
 *    other makers in their titles ("SCHNIEDER Meyle Part", "FEBI Water Pump"),
 *    so they look like a supplier's label, not a maker. Typing one still finds
 *    its listings as ordinary words, as before.
 *
 * `typed` are the forms read from a search, compared word by word with
 * letters and digits only ("Mann-Filter" and "mannfilter" are one form, an
 * accent is ignored). `listed` are the spellings looked for in a listing's
 * brand and title; the index does not fold accents, so "lemförder" is listed
 * beside "lemforder". When `listed` is absent the typed forms are used.
 */

export interface ProductBrand {
  /** The name shown to the buyer. */
  name: string;
  typed: readonly string[];
  listed?: readonly string[];
  /**
   * Title phrases that contain the name but mean another brand: "febi
   * bilstein" is Febi, not Bilstein.
   */
  notInTitle?: readonly string[];
}

const brand = (
  name: string,
  typed: readonly string[] = [name.toLowerCase()],
  extra: Pick<ProductBrand, 'listed' | 'notInTitle'> = {},
): ProductBrand => ({ name, typed, ...extra });

export const PRODUCT_BRANDS: readonly ProductBrand[] = [
  brand('ACDelco', ['acdelco', 'ac delco']),
  brand('Aisin'),
  brand('Arnott'),
  brand('Asimco'),
  brand('ATE'),
  brand('Bando'),
  brand('Behr'),
  brand('Beru'),
  brand('BGA'),
  brand('Bilstein', ['bilstein'], { notInTitle: ['febi bilstein'] }),
  brand('Blue Print', ['blue print', 'blueprint']),
  brand('Boge'),
  brand('Bosal'),
  // "bosh" is the misspelling already mapped to Bosch at import.
  brand('Bosch', ['bosch', 'bosh']),
  brand('Brembo'),
  brand('Bremi'),
  brand('ContiTech', ['contitech']),
  brand('Corteco'),
  brand('Dayco'),
  brand('Delphi'),
  brand('Denso'),
  brand('Depo'),
  brand('Dorman'),
  brand('DT Spare Parts', ['dt spare parts']),
  brand('Elring', ['elring klinger', 'elring']),
  brand('FAG'),
  brand('Febest'),
  brand('Febi', ['febi bilstein', 'febi']),
  brand('Ferodo'),
  brand('FTE'),
  brand('Gates'),
  brand('Geba'),
  brand('Glyco'),
  brand('GMB'),
  brand('Goetze'),
  brand('Hella'),
  brand('Hengst'),
  brand('INA'),
  brand('Kolbenschmidt', ['kolbenschmidt', 'ks kolbenschmidt']),
  brand('KYB', ['kyb', 'kayaba']),
  brand('Lemförder', ['lemforder', 'lemfoerder'], {
    listed: ['lemforder', 'lemförder', 'lemfoerder'],
  }),
  brand('LuK', ['luk']),
  brand('Lynxauto', ['lynxauto']),
  brand('Magneti Marelli', ['magneti marelli', 'marelli']),
  brand('Mahle'),
  brand('Mando'),
  brand('Mann-Filter', ['mann filter', 'mannfilter', 'mann hummel', 'mann'], {
    listed: ['mann filter', 'mann'],
  }),
  brand('Maxgear'),
  brand('Metelli'),
  brand('Metzger'),
  brand('Mevotech'),
  brand('Meyle'),
  brand('Monroe'),
  brand('Moog'),
  brand('Mopar'),
  brand('Motorcraft'),
  brand('NAPA'),
  brand('NGK'),
  brand('Nissens'),
  brand('NRF'),
  brand('NTY'),
  brand('Osram'),
  brand('Pagid'),
  brand('Philips'),
  brand('Pierburg'),
  brand('Quinton Hazell', ['quinton hazell']),
  brand('Rexroth'),
  brand('Sachs'),
  brand('Sampa'),
  brand('Sankei Roki', ['sankei roki', 'sankei']),
  brand('SKF'),
  brand('Stabilus'),
  brand('Stellox'),
  brand('Swag'),
  brand('SWF'),
  brand('Tedgum'),
  brand('Textar'),
  brand('Topran'),
  brand('Trucktec', ['trucktec', 'truck tec']),
  brand('TRW'),
  brand('Vaico'),
  brand('Valeo'),
  brand('VDO'),
  brand('Vemo'),
  brand('Victor Reinz', ['victor reinz', 'reinz']),
  brand('Wabco'),
  brand('Wahler'),
  brand('Zekkert'),
  brand('ZF'),
  brand('Zimmermann'),
];
