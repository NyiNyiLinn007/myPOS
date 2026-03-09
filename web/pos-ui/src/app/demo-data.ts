import type { CatalogItem, PosStore } from './types';

interface DemoProductSeed {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  description: string;
  unitOfMeasure: string;
  taxRateBps: number;
  taxRateCode: string;
  taxInclusive: boolean;
  prices: Record<string, number>;
  availabilityByStore: Record<string, number>;
}

export const demoStores: PosStore[] = [
  {
    code: 'YGN-01',
    currencyCodes: ['MMK', 'USD'],
    id: '22222222-2222-2222-2222-222222222222',
    name: 'Yangon Flagship',
    regionLabel: 'Downtown counter'
  },
  {
    code: 'MDY-02',
    currencyCodes: ['MMK', 'USD'],
    id: '33333333-3333-3333-3333-333333333333',
    name: 'Mandalay Market Hall',
    regionLabel: 'Transit kiosk'
  }
];

const seeds: DemoProductSeed[] = [
  {
    availabilityByStore: {
      '22222222-2222-2222-2222-222222222222': 34,
      '33333333-3333-3333-3333-333333333333': 21
    },
    barcode: '8010001000012',
    description: 'Cold-brew tamarind spritz with jaggery and sea salt.',
    id: '44444444-4444-4444-4444-444444444441',
    name: 'Tamarind Spark',
    prices: {
      MMK: 420000,
      USD: 2100
    },
    sku: 'SPARK-TAM-01',
    taxInclusive: false,
    taxRateBps: 500,
    taxRateCode: 'STD5',
    unitOfMeasure: 'bottle'
  },
  {
    availabilityByStore: {
      '22222222-2222-2222-2222-222222222222': 19,
      '33333333-3333-3333-3333-333333333333': 14
    },
    barcode: '8010001000013',
    description: 'Pressed tea leaf salad kit with crisp beans and sesame crunch.',
    id: '44444444-4444-4444-4444-444444444442',
    name: 'Lahpet Kit',
    prices: {
      MMK: 690000,
      USD: 3400
    },
    sku: 'SALAD-LHP-02',
    taxInclusive: false,
    taxRateBps: 500,
    taxRateCode: 'STD5',
    unitOfMeasure: 'pack'
  },
  {
    availabilityByStore: {
      '22222222-2222-2222-2222-222222222222': 56,
      '33333333-3333-3333-3333-333333333333': 42
    },
    barcode: '8010001000014',
    description: 'Single-origin Shan coffee beans roasted for espresso service.',
    id: '44444444-4444-4444-4444-444444444443',
    name: 'Shan Roast Beans',
    prices: {
      MMK: 1280000,
      USD: 6400
    },
    sku: 'COFFEE-SHN-03',
    taxInclusive: false,
    taxRateBps: 500,
    taxRateCode: 'STD5',
    unitOfMeasure: 'bag'
  },
  {
    availabilityByStore: {
      '22222222-2222-2222-2222-222222222222': 73,
      '33333333-3333-3333-3333-333333333333': 38
    },
    barcode: '8010001000015',
    description: 'Palm sugar shortbread for the quick checkout counter.',
    id: '44444444-4444-4444-4444-444444444444',
    name: 'Palm Crisp',
    prices: {
      MMK: 250000,
      USD: 1300
    },
    sku: 'SNACK-PLM-04',
    taxInclusive: false,
    taxRateBps: 500,
    taxRateCode: 'STD5',
    unitOfMeasure: 'box'
  },
  {
    availabilityByStore: {
      '22222222-2222-2222-2222-222222222222': 12,
      '33333333-3333-3333-3333-333333333333': 9
    },
    barcode: '8010001000016',
    description: 'Travel-ready receipt paper six-pack for thermal printers.',
    id: '44444444-4444-4444-4444-444444444445',
    name: 'Thermal Roll Pack',
    prices: {
      MMK: 910000,
      USD: 4550
    },
    sku: 'SUPPLY-THM-05',
    taxInclusive: false,
    taxRateBps: 0,
    taxRateCode: 'ZERO',
    unitOfMeasure: 'pack'
  },
  {
    availabilityByStore: {
      '22222222-2222-2222-2222-222222222222': 28,
      '33333333-3333-3333-3333-333333333333': 31
    },
    barcode: '8010001000017',
    description: 'Sparkling yuzu soda tuned for quick-service combo sales.',
    id: '44444444-4444-4444-4444-444444444446',
    name: 'Yuzu Rush',
    prices: {
      MMK: 470000,
      USD: 2350
    },
    sku: 'SODA-YZU-06',
    taxInclusive: false,
    taxRateBps: 500,
    taxRateCode: 'STD5',
    unitOfMeasure: 'can'
  }
];

export const buildDemoCatalog = (storeId: string, currencyCode: string): CatalogItem[] =>
  seeds
    .filter((seed) => seed.availabilityByStore[storeId] !== undefined && seed.prices[currencyCode] !== undefined)
    .map((seed) => ({
      amountMinor: seed.prices[currencyCode]!,
      availableQty: seed.availabilityByStore[storeId]!,
      barcode: seed.barcode,
      currencyCode,
      description: seed.description,
      id: seed.id,
      name: seed.name,
      sku: seed.sku,
      source: 'demo',
      storeId,
      taxInclusive: seed.taxInclusive,
      taxRateBps: seed.taxRateBps,
      taxRateCode: seed.taxRateCode,
      unitOfMeasure: seed.unitOfMeasure
    }));

export const buildAllDemoCatalog = (): CatalogItem[] =>
  demoStores.flatMap((store) =>
    store.currencyCodes.flatMap((currencyCode) => buildDemoCatalog(store.id, currencyCode))
  );
