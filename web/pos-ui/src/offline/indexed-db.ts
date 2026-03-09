import type { CatalogItem, SaleReceipt, SyncAction } from '../app/types';

const DB_NAME = 'enterprise-pos-pos-ui';
const DB_VERSION = 1;

type StoreName = 'catalog' | 'receipts' | 'settings' | 'syncActions';

interface CatalogRecord extends CatalogItem {
  cacheKey: string;
  syncedAt: string;
}

interface KeyValueRecord {
  key: string;
  value: string;
}

const requestToPromise = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });

const transactionComplete = (transaction: IDBTransaction): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted.'));
  });

const openDatabase = (): Promise<IDBDatabase> =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains('catalog')) {
        const store = database.createObjectStore('catalog', { keyPath: 'cacheKey' });
        store.createIndex('by-store-currency', ['storeId', 'currencyCode'], { unique: false });
      }

      if (!database.objectStoreNames.contains('syncActions')) {
        database.createObjectStore('syncActions', { keyPath: 'id' });
      }

      if (!database.objectStoreNames.contains('receipts')) {
        const store = database.createObjectStore('receipts', { keyPath: 'id' });
        store.createIndex('by-created-at', 'createdAt', { unique: false });
      }

      if (!database.objectStoreNames.contains('settings')) {
        database.createObjectStore('settings', { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open IndexedDB.'));
  });

const runReadTransaction = async <T>(
  storeName: StoreName,
  work: (store: IDBObjectStore) => Promise<T>
): Promise<T> => {
  const database = await openDatabase();

  try {
    const transaction = database.transaction(storeName, 'readonly');
    const store = transaction.objectStore(storeName);
    const result = await work(store);
    await transactionComplete(transaction);
    return result;
  } finally {
    database.close();
  }
};

const runWriteTransaction = async (
  storeNames: StoreName[],
  work: (transaction: IDBTransaction) => Promise<void>
): Promise<void> => {
  const database = await openDatabase();

  try {
    const transaction = database.transaction(storeNames, 'readwrite');
    await work(transaction);
    await transactionComplete(transaction);
  } finally {
    database.close();
  }
};

const toCatalogRecord = (item: CatalogItem): CatalogRecord => ({
  ...item,
  cacheKey: `${item.storeId}:${item.currencyCode}:${item.id}`,
  syncedAt: new Date().toISOString()
});

const fromCatalogRecord = (record: CatalogRecord): CatalogItem => ({
  amountMinor: record.amountMinor,
  availableQty: record.availableQty,
  barcode: record.barcode,
  currencyCode: record.currencyCode,
  description: record.description,
  id: record.id,
  name: record.name,
  sku: record.sku,
  source: record.source,
  storeId: record.storeId,
  taxInclusive: record.taxInclusive,
  taxRateBps: record.taxRateBps,
  taxRateCode: record.taxRateCode,
  unitOfMeasure: record.unitOfMeasure
});

export const seedCatalogIfEmpty = async (items: CatalogItem[]): Promise<void> => {
  const count = await runReadTransaction('catalog', async (store) => requestToPromise(store.count()));

  if (count > 0) {
    return;
  }

  await saveCatalogItems(items);
};

export const saveCatalogItems = async (items: CatalogItem[]): Promise<void> => {
  if (items.length === 0) {
    return;
  }

  await runWriteTransaction(['catalog'], async (transaction) => {
    const store = transaction.objectStore('catalog');

    for (const item of items) {
      store.put(toCatalogRecord(item));
    }
  });
};

export const searchCatalogItems = async (input: {
  barcode?: string;
  currencyCode: string;
  q?: string;
  storeId: string;
}): Promise<CatalogItem[]> => {
  const records = await runReadTransaction('catalog', async (store) => {
    const index = store.index('by-store-currency');
    return requestToPromise(index.getAll([input.storeId, input.currencyCode]));
  });

  const normalizedQuery = input.q?.trim().toLowerCase() ?? '';
  const normalizedBarcode = input.barcode?.trim();
  const deduplicated = new Map<string, CatalogItem>();

  for (const record of records as CatalogRecord[]) {
    const item = fromCatalogRecord(record);
    const matchesQuery =
      normalizedQuery.length === 0 ||
      item.name.toLowerCase().includes(normalizedQuery) ||
      item.sku.toLowerCase().includes(normalizedQuery) ||
      item.barcode?.includes(normalizedQuery) === true;
    const matchesBarcode =
      !normalizedBarcode || item.barcode === normalizedBarcode || item.sku === normalizedBarcode;

    if (!matchesQuery || !matchesBarcode) {
      continue;
    }

    const existing = deduplicated.get(item.id);

    if (!existing || (existing.source === 'demo' && item.source === 'remote')) {
      deduplicated.set(item.id, item);
    }
  }

  return [...deduplicated.values()].sort((left, right) => left.name.localeCompare(right.name));
};

export const saveReceipt = async (receipt: SaleReceipt): Promise<void> => {
  await runWriteTransaction(['receipts'], async (transaction) => {
    transaction.objectStore('receipts').put(receipt);
  });
};

export const listRecentReceipts = async (limit = 6): Promise<SaleReceipt[]> => {
  const receipts = await runReadTransaction('receipts', async (store) =>
    requestToPromise(store.getAll())
  );

  return (receipts as SaleReceipt[])
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, limit);
};

export const enqueueSyncAction = async (action: SyncAction): Promise<void> => {
  await runWriteTransaction(['syncActions'], async (transaction) => {
    transaction.objectStore('syncActions').put(action);
  });
};

export const listSyncActions = async (): Promise<SyncAction[]> => {
  const actions = await runReadTransaction('syncActions', async (store) =>
    requestToPromise(store.getAll())
  );

  return (actions as SyncAction[]).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
};

export const replaceSyncAction = async (action: SyncAction): Promise<void> => {
  await runWriteTransaction(['syncActions'], async (transaction) => {
    transaction.objectStore('syncActions').put(action);
  });
};

export const removeSyncAction = async (actionId: string): Promise<void> => {
  await runWriteTransaction(['syncActions'], async (transaction) => {
    transaction.objectStore('syncActions').delete(actionId);
  });
};

export const readSetting = async (key: string): Promise<string | null> => {
  const record = await runReadTransaction('settings', async (store) =>
    requestToPromise(store.get(key))
  );

  return ((record as KeyValueRecord | undefined)?.value ?? null);
};

export const writeSetting = async (key: string, value: string): Promise<void> => {
  await runWriteTransaction(['settings'], async (transaction) => {
    transaction.objectStore('settings').put({ key, value });
  });
};
