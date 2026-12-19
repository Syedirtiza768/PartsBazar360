import { CATALOG_HIDDEN_KEY } from '@repo/catalog-contracts';
import {
  buildStorefrontDocument,
  fitmentSourceKind,
} from './storefront-document.builder';
import {
  PROTECTED_INDEXES,
  STOREFRONT_INDEX,
  buildStorefrontIndexBody,
  storefrontMappedFields,
  storefrontMappedOfferFields,
} from './storefront-index.schema';

const NOW = new Date('2026-12-12T08:00:00.000Z');

const offer = (over: Record<string, unknown> = {}) => ({
  id: 'offer-1',
  sellerId: 'seller-1',
  sellerName: 'Acme Parts',
  price: 100,
  currency: 'USD',
  condition: 'USED',
  partSource: 'OEM',
  qualityTier: 'USED',
  status: 'ACTIVE',
  sourceTag: 'SAL',
  sellerSku: 'BLA53567',
  seller: { name: 'Acme Parts', onboardingStatus: 'ACTIVE' },
  ...over,
});

const fitment = (over: Record<string, unknown> = {}) => ({
  vehicleConfigId: 'cfg-camry-2019',
  evidenceLevel: 'B',
  confidence: 0.9,
  source: 'TITLE_MVL',
  make: 'Toyota',
  model: 'Camry',
  startYear: 2018,
  endYear: 2020,
  ...over,
});

const part = (over: Record<string, unknown> = {}) => ({
  id: 'part-1',
  title: 'Toyota Camry Front Left Brake Pad Set 04465-33471',
  brand: 'toyota',
  category: 'Brakes',
  categoryGroup: 'Brake System',
  partType: 'SALVAGE_OEM',
  partSource: 'OEM',
  qualityTier: 'USED',
  fitmentStatus: 'CONFIRMED',
  fitmentConfidence: 0.9,
  manufacturerPartNumber: '04465-33471',
  genuineOemPartNumber: null,
  oeNumbers: ['04465-33471', '0446533470'],
  imageUrls: ['https://example.test/a.jpg'],
  listingUrl: null,
  ebayItemId: null,
  compatibility: [],
  partNumbers: [],
  fitments: [],
  offers: [offer()],
  createdAt: new Date('2026-08-01T00:00:00.000Z'),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  ...over,
});

const build = (over: Record<string, unknown> = {}, context = {}) =>
  buildStorefrontDocument(part(over), { now: NOW, ...context });

describe('storefront index schema', () => {
  it('targets canonical_parts_v4 and protects the live indexes', () => {
    expect(STOREFRONT_INDEX).toBe('canonical_parts_v4');
    expect(PROTECTED_INDEXES).toEqual(
      expect.arrayContaining([
        'canonical_parts',
        'canonical_parts_v3',
        'parts_search',
      ]),
    );
    expect(PROTECTED_INDEXES).not.toContain(STOREFRONT_INDEX);
  });

  it('is strict, so an undeclared field fails the write', () => {
    expect(buildStorefrontIndexBody().mappings.dynamic).toBe('strict');
  });

  it('keeps the type and analyser of every field the route reads today', () => {
    const fields = buildStorefrontIndexBody().mappings.properties as Record<
      string,
      any
    >;
    // text with a keyword sub-field and the default analyser, as in the live index
    for (const name of [
      'title',
      'brand',
      'category',
      'categoryGroup',
      'partType',
      'makes',
      'manufacturerPartNumber',
      'sourceTags',
      'conditions',
    ]) {
      expect(fields[name].type).toBe('text');
      expect(fields[name].analyzer).toBeUndefined();
      expect(fields[name].fields.keyword.type).toBe('keyword');
    }
    for (const name of [
      'id',
      'oeNumbers',
      'normalizedPartNumbers',
      'interchangePartNumbers',
      'fitments',
      'partSource',
      'qualityTier',
      'fitmentStatus',
    ])
      expect(fields[name].type).toBe('keyword');
    expect(fields.minPrice.type).toBe('float');
    expect(fields.createdAt.type).toBe('date');
    expect(fields.hasImage.type).toBe('boolean');
    expect(fields.offers.type).toBe('nested');
    for (const name of ['id', 'currency', 'condition', 'sellerId', 'sourceTag'])
      expect(fields.offers.properties[name].type).toBe('keyword');
    expect(fields.offers.properties.price.type).toBe('float');
  });

  it('declares no field for descriptions, raw number rows or seller SKUs', () => {
    const fields = storefrontMappedFields();
    for (const name of [
      'description',
      'partNumbers',
      'compatibility',
      'skuNumbers',
      'sellerIds',
      'sellerNames',
      'supersededNumbers',
      'universal',
    ])
      expect(fields).not.toContain(name);
  });
});

describe('buildStorefrontDocument', () => {
  it('emits only fields the strict mapping declares', () => {
    const document = build({
      fitments: [fitment(), fitment({ source: 'EBAY_MVL' })],
      compatibility: [{ make: 'Toyota', model: 'Camry', year: 2019 }],
      partNumbers: [
        {
          numberType: 'BRAND_MPN',
          normalizedNumber: '0446533471',
          displayNumber: '04465-33471',
        },
      ],
    })!;
    const mapped = new Set(storefrontMappedFields());
    for (const key of Object.keys(document)) expect(mapped).toContain(key);
    const mappedOffer = new Set(storefrontMappedOfferFields());
    for (const indexed of document.offers as Array<Record<string, unknown>>)
      for (const key of Object.keys(indexed))
        expect(mappedOffer).toContain(key);
    // and declares nothing it never emits
    for (const key of mapped) expect(Object.keys(document)).toContain(key);
  });

  describe('which parts are indexed', () => {
    it('drops a part hidden from the catalogue', () => {
      expect(
        build({ itemSpecifics: { [CATALOG_HIDDEN_KEY]: true } }),
      ).toBeNull();
    });

    it('drops a part with no offer, an inactive offer or an inactive seller', () => {
      expect(build({ offers: [] })).toBeNull();
      expect(build({ offers: [offer({ status: 'INACTIVE' })] })).toBeNull();
      expect(
        build({
          offers: [
            offer({ seller: { name: 'Acme', onboardingStatus: 'SUSPENDED' } }),
          ],
        }),
      ).toBeNull();
    });

    it('drops the hidden inventory supplier', () => {
      expect(
        build({
          offers: [offer({ sellerId: 'seed-febest-inventory-supplier' })],
        }),
      ).toBeNull();
      expect(
        build({
          offers: [
            offer({
              sellerName: 'Febest Inventory Supplier',
              seller: {
                name: 'Febest Inventory Supplier',
                onboardingStatus: 'ACTIVE',
              },
            }),
          ],
        }),
      ).toBeNull();
    });

    it('keeps an offer priced at zero, as the index does today', () => {
      const document = build({ offers: [offer({ price: 0 })] })!;
      expect(document.offers).toHaveLength(1);
      expect(document.minPrice).toBe(0);
    });

    it('lets Superior outrank Blackline on the same part', () => {
      const document = build({
        offers: [
          offer({
            id: 'o-blk',
            sellerId: 'seller-blackline-auto-parts',
            sellerName: 'Blackline Auto Parts',
            seller: {
              name: 'Blackline Auto Parts',
              onboardingStatus: 'ACTIVE',
            },
            price: 10,
            sourceTag: 'BLK',
          }),
          offer({
            id: 'o-sup',
            sellerId: 'seller-superior-auto-parts',
            sellerName: 'Superior Auto Parts',
            seller: { name: 'Superior Auto Parts', onboardingStatus: 'ACTIVE' },
            price: 50,
            sourceTag: 'STX',
          }),
        ],
      })!;
      expect((document.offers as any[]).map((o) => o.id)).toEqual(['o-sup']);
      expect(document.minPrice).toBe(50);
      expect(document.sourceTags).toEqual(['STX']);
    });
  });

  describe('fields the route reads today', () => {
    it('keeps provenance in partType and canonicalises the brand', () => {
      const document = build()!;
      expect(document.partType).toBe('SALVAGE_OEM');
      expect(document.brand).toBe('Toyota');
      expect(document.category).toBe('Brakes');
      expect(document.categoryGroup).toBe('Brake System');
      expect(document.hasImage).toBe(true);
      expect(document.imageUrls).toEqual(['https://example.test/a.jpg']);
      expect(document.createdAt).toBe('2026-08-01T00:00:00.000Z');
    });

    it('drops placeholder numbers from the boosted fields', () => {
      const document = build({
        manufacturerPartNumber: 'USED',
        oeNumbers: ['N/A', 'BUMPER', '52119-60481'],
      })!;
      expect(document.manufacturerPartNumber).toBeNull();
      expect(document.oeNumbers).toEqual(['52119-60481']);
      expect(document.normalizedPartNumbers).toEqual(['5211960481']);
      expect(document.searchNumbers).toEqual(['5211960481']);
    });

    it('rolls offer conditions and feed tags up to the part', () => {
      const document = build({
        offers: [
          offer({ id: 'o1', condition: 'USED', sourceTag: 'SAL' }),
          offer({ id: 'o2', condition: 'NEW', sourceTag: 'BST' }),
          offer({ id: 'o3', condition: 'NEW', sourceTag: 'BST' }),
        ],
      })!;
      expect(document.conditions).toEqual(['USED', 'NEW']);
      expect(document.sourceTags).toEqual(['SAL', 'BST']);
    });

    it('says a part with no photo has none', () => {
      expect(build({ imageUrls: [] })!.hasImage).toBe(false);
    });
  });

  describe('numbers', () => {
    it('normalises the numbers on the part itself when it has no number rows', () => {
      // The case 73% of the live index gets wrong: no rows, so no normalised number.
      const document = build()!;
      expect(document.normalizedPartNumbers).toEqual([
        '0446533471',
        '0446533470',
      ]);
      expect(document.searchNumbers).toEqual(['0446533471', '0446533470']);
    });

    it('adds catalogue rows and keeps cross-references apart', () => {
      const document = build({
        partNumbers: [
          {
            numberType: 'BRAND_MPN',
            normalizedNumber: 'GDB3425',
            displayNumber: 'GDB 3425',
          },
          {
            numberType: 'OEM_CROSS_REFERENCE',
            normalizedNumber: '2213306311',
            displayNumber: '221 330 63 11',
          },
        ],
      })!;
      expect(document.normalizedPartNumbers).toEqual([
        '0446533471',
        '0446533470',
        'GDB3425',
      ]);
      expect(document.interchangePartNumbers).toEqual(['2213306311']);
      expect(document.searchNumbers).toEqual([
        '0446533471',
        '0446533470',
        'GDB3425',
        '2213306311',
      ]);
    });

    it('never indexes a seller SKU as a searchable number', () => {
      const document = build({
        partNumbers: [
          {
            numberType: 'SELLER_SKU',
            normalizedNumber: 'BLA53567',
            displayNumber: 'BLA-53567',
          },
          { numberType: 'SKU', normalizedNumber: 'SKU99881' },
        ],
      })!;
      const everything = JSON.stringify(document);
      expect(everything).not.toContain('BLA53567');
      expect(everything).not.toContain('BLA-53567');
      expect(everything).not.toContain('SKU99881');
    });

    it('uses the genuine OEM number when the part has one', () => {
      const document = build({ genuineOemPartNumber: 'A 221 330 63 11' })!;
      expect(document.searchNumbers).toContain('A2213306311');
    });

    it('ignores fragments too short to identify a part', () => {
      const document = build({
        manufacturerPartNumber: null,
        oeNumbers: [],
        partNumbers: [{ numberType: 'BRAND_MPN', normalizedNumber: 'A1' }],
      })!;
      expect(document.normalizedPartNumbers).toEqual([]);
      expect(document.searchNumbers).toEqual([]);
    });
  });

  describe('vehicles', () => {
    it('lists a configuration for a level A or B row with confidence 0.8, any source', () => {
      const document = build({
        fitments: [
          fitment({ vehicleConfigId: 'a', evidenceLevel: 'A', confidence: 1 }),
          fitment({
            vehicleConfigId: 'b',
            evidenceLevel: 'B',
            confidence: 0.8,
          }),
          fitment({ vehicleConfigId: 'low', confidence: 0.79 }),
          fitment({ vehicleConfigId: 'c', evidenceLevel: 'C', confidence: 1 }),
          fitment({ vehicleConfigId: 'd', evidenceLevel: 'D', source: null }),
          fitment({ vehicleConfigId: 'a', evidenceLevel: 'A', confidence: 1 }),
        ],
      })!;
      expect(document.fitments).toEqual(['a', 'b']);
    });

    it('never calls a title or list row confirmed', () => {
      const document = build({
        fitments: [
          fitment({ vehicleConfigId: 'title', source: 'TITLE_MVL' }),
          fitment({ vehicleConfigId: 'backfill', source: 'MVL_BACKFILL' }),
          fitment({ vehicleConfigId: 'ebay', source: 'EBAY_MVL' }),
          fitment({ vehicleConfigId: 'febest', source: 'febest_website_mvl' }),
          fitment({ vehicleConfigId: 'none', source: null }),
        ],
      })!;
      expect(document.fitments).toEqual([
        'title',
        'backfill',
        'ebay',
        'febest',
        'none',
      ]);
      expect(document.fitmentsListed).toEqual(['ebay', 'febest']);
      expect(document.fitmentsConfirmed).toEqual([]);
    });

    it('confirms only an approved exact-fit source at level A or B', () => {
      const document = build({
        fitments: [
          fitment({
            vehicleConfigId: 'oem',
            source: 'OEM_CATALOG_EXACT_FITMENT',
          }),
          fitment({
            vehicleConfigId: 'weak',
            source: 'OEM_CATALOG_EXACT_FITMENT',
            evidenceLevel: 'C',
          }),
        ],
      })!;
      expect(document.fitmentsConfirmed).toEqual(['oem']);
      expect(document.fitments).toEqual(['oem']);
      expect(document.fitmentsListed).toEqual([]);
    });

    it('names where a row came from', () => {
      expect(fitmentSourceKind('MANUAL_EXACT_FITMENT_REVIEW')).toBe('approved');
      expect(fitmentSourceKind(' lemforder_fcpeuro_mvl ')).toBe('listed');
      expect(fitmentSourceKind('TITLE_MVL')).toBe('title');
      expect(fitmentSourceKind('OE_BACKFILL')).toBe('other');
      expect(fitmentSourceKind(null)).toBe('other');
    });

    it('takes makes from the compatibility list and from fitment rows', () => {
      const document = build({
        compatibility: [{ make: 'VW', model: 'Golf' }],
        fitments: [fitment({ make: 'toyota' }), fitment({ make: 'Lexus' })],
      })!;
      expect(document.makes).toEqual(['Volkswagen', 'Toyota', 'Lexus']);
    });

    it('lists models and years from fitment rows by the picker’s year rule', () => {
      const document = build({ fitments: [fitment()] })!;
      expect(document.vehicleModels).toEqual(['toyota|camry']);
      expect(document.vehicleModelYears).toEqual([
        'toyota|camry|2018',
        'toyota|camry|2019',
        'toyota|camry|2020',
      ]);
    });

    it('keys a model the way the search reads it', () => {
      const document = build({
        fitments: [
          fitment({
            make: 'Mercedes-Benz',
            model: 'S-Class',
            startYear: 2014,
            endYear: 2014,
          }),
        ],
      })!;
      expect(document.vehicleModels).toEqual(['mercedesbenz|sclass']);
      expect(document.vehicleModelYears).toEqual(['mercedesbenz|sclass|2014']);
    });

    it('lists no model from a row too weak for the vehicle filter', () => {
      const document = build({
        fitments: [fitment({ evidenceLevel: 'D', confidence: 0.4 })],
      })!;
      expect(document.fitments).toEqual([]);
      expect(document.vehicleModels).toEqual([]);
      expect(document.vehicleModelYears).toEqual([]);
      // the make still counts, as it does in the index today
      expect(document.makes).toEqual(['Toyota']);
    });

    it('lists a model with no years when the row has no start year', () => {
      const document = build({
        fitments: [fitment({ startYear: null, endYear: null })],
      })!;
      expect(document.vehicleModels).toEqual(['toyota|camry']);
      expect(document.vehicleModelYears).toEqual([]);
    });

    it('indexes a compatibility-list model only when the vehicle tables know it', () => {
      const compatibility = [
        { make: 'Toyota', model: 'Land Cruiser', yearFrom: 2016, yearTo: 2017 },
        { make: 'Toyota', model: 'Fits many models see description' },
        { make: 'Nissan', model: 'Sunny', year: '-' },
        { make: 'Nissan', model: 'Patrol', year: 2015 },
      ];
      const knownModel = (make: string, model: string) =>
        ['toyota|landcruiser', 'nissan|sunny', 'nissan|patrol'].includes(
          `${make}|${model}`,
        );

      const withTables = build({ compatibility }, { knownModel })!;
      expect(withTables.vehicleModels).toEqual([
        'toyota|landcruiser',
        'nissan|sunny',
        'nissan|patrol',
      ]);
      expect(withTables.vehicleModelYears).toEqual([
        'toyota|landcruiser|2016',
        'toyota|landcruiser|2017',
        'nissan|patrol|2015',
      ]);

      const withoutTables = build({ compatibility })!;
      expect(withoutTables.vehicleModels).toEqual([]);
      expect(withoutTables.makes).toEqual(['Toyota', 'Nissan']);
    });

    it('ignores a compatibility row whose make or model is not text', () => {
      const document = build(
        {
          compatibility: [
            { make: { name: 'Toyota' }, model: 'Camry' },
            { make: 'Toyota', model: ['Camry'] },
            { make: 'Toyota', model: 3 },
          ],
        },
        { knownModel: () => true },
      )!;
      expect(document.vehicleModels).toEqual(['toyota|3']);
    });

    it('does not put a compatibility-list vehicle into the vehicle filter', () => {
      const document = build(
        { compatibility: [{ make: 'Toyota', model: 'Camry', year: 2019 }] },
        { knownModel: () => true },
      )!;
      expect(document.fitments).toEqual([]);
      expect(document.fitmentsListed).toEqual([]);
      expect(document.fitmentsConfirmed).toEqual([]);
    });
  });

  describe('prices', () => {
    it('keeps the stored price and adds the price in AED', () => {
      const document = build({
        offers: [
          offer({ id: 'usd', price: 100, currency: 'USD' }),
          offer({ id: 'aed', price: 300, currency: 'AED' }),
          offer({ id: 'none', price: 500, currency: null }),
        ],
      })!;
      const offers = document.offers as any[];
      expect(
        offers.map((o) => [o.id, o.price, o.currency, o.priceAed]),
      ).toEqual([
        ['usd', 100, 'USD', 367.25],
        ['aed', 300, 'AED', 300],
        ['none', 500, null, 500],
      ]);
      // as stored, mixed currencies: what the route sorts and filters on today
      expect(document.minPrice).toBe(100);
      expect(document.minPriceAed).toBe(300);
    });

    it('keeps seller identity inside the offer, where the route reads it', () => {
      const [indexed] = build()!.offers as any[];
      expect(indexed).toEqual({
        id: 'offer-1',
        price: 100,
        currency: 'USD',
        condition: 'USED',
        partSource: 'OEM',
        qualityTier: 'USED',
        sellerId: 'seller-1',
        sellerName: 'Acme Parts',
        sourceTag: 'SAL',
        priceAed: 367.25,
      });
    });
  });

  describe('new part-level readings', () => {
    it('reads the part type, side and positions from the title', () => {
      const document = build()!;
      expect(document.partTypeKey).toBe('Brake Pad');
      expect(document.side).toBe('LEFT');
      expect(document.positions).toEqual(['FRONT']);
    });

    it('does not read a position, a material or the word "light" as a part type', () => {
      expect(
        build({ title: 'Audi Q7 Second Row Center Seat Headrest 4L0883901' })!
          .partTypeKey,
      ).not.toBe('Center');
      expect(
        build({ title: 'Aluminium Bracket Light Grey 12345' })!.partTypeKey,
      ).toBeNull();
      // a named light is still a part type
      expect(
        build({ title: 'Toyota Camry Tail Lamp Left 81560-06340' })!
          .partTypeKey,
      ).toBe('Tail Light');
    });

    it('never puts provenance in the part type read from the title', () => {
      const document = build({
        title: 'Genuine OEM salvage part 12345',
        partType: 'SALVAGE_OEM',
      })!;
      expect(document.partTypeKey).toBeNull();
    });

    it('tells a vehicle make from a parts brand', () => {
      expect(build({ brand: 'Toyota' })!.brandKind).toBe('VEHICLE_MAKE');
      expect(build({ brand: 'bosh' })!.brand).toBe('BOSCH');
      expect(build({ brand: 'bosh' })!.brandKind).toBe('PARTS_BRAND');
      expect(build({ brand: null })!.brandKind).toBeNull();
    });

    it('stamps when the document was built', () => {
      const document = build()!;
      expect(document.indexedAt).toBe('2026-12-12T08:00:00.000Z');
      expect(document.updatedAt).toBe('2026-12-01T00:00:00.000Z');
    });
  });
});
