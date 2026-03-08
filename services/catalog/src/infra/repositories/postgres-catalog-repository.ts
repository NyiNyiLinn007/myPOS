import type { PoolClient } from 'pg';

import type {
  ProductDetail,
  ProductPriceRecord,
  ProductRecord,
  ProductSearchResult,
  StoreRecord,
  TaxRateRecord
} from '../../domain/models';
import type { PgDatabase } from '../database';
import type {
  CatalogRepository,
  CreatePriceInput,
  CreateProductInput,
  CreateStoreInput,
  CreateTaxRateInput,
  SearchProductsInput
} from './contracts';

interface StoreRow {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  status: 'active' | 'inactive';
  created_at: Date;
  updated_at: Date;
}

interface TaxRateRow {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  rate_bps: number;
  jurisdiction: string | null;
  inclusive: boolean;
  created_at: Date;
  updated_at: Date;
}

interface ProductRow {
  id: string;
  tenant_id: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string | null;
  unit_of_measure: string;
  status: 'active' | 'archived';
  tax_rate_id: string;
  created_at: Date;
  updated_at: Date;
}

interface PriceRow {
  id: string;
  product_id: string;
  store_id: string | null;
  currency_code: string;
  amount_minor: string;
  effective_from: Date;
  effective_to: Date | null;
  created_at: Date;
}

interface ProductSearchRow {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  unit_of_measure: string;
  tax_rate_bps: number;
  currency_code: string | null;
  amount_minor: string | null;
  on_hand_qty: string | null;
  reserved_qty: string | null;
}

interface ProductDetailRow extends ProductSearchRow {
  description: string | null;
  tax_rate_id: string;
  tax_rate_code: string;
  inclusive: boolean;
}

const toNumber = (value: string | null): number => (value === null ? 0 : Number(value));

const mapStoreRow = (row: StoreRow): StoreRecord => ({
  code: row.code,
  createdAt: row.created_at,
  id: row.id,
  name: row.name,
  status: row.status,
  tenantId: row.tenant_id,
  updatedAt: row.updated_at
});

const mapTaxRateRow = (row: TaxRateRow): TaxRateRecord => ({
  code: row.code,
  createdAt: row.created_at,
  id: row.id,
  inclusive: row.inclusive,
  jurisdiction: row.jurisdiction,
  name: row.name,
  rateBps: row.rate_bps,
  tenantId: row.tenant_id,
  updatedAt: row.updated_at
});

const mapProductRow = (row: ProductRow): ProductRecord => ({
  barcode: row.barcode,
  createdAt: row.created_at,
  description: row.description,
  id: row.id,
  name: row.name,
  sku: row.sku,
  status: row.status,
  taxRateId: row.tax_rate_id,
  tenantId: row.tenant_id,
  unitOfMeasure: row.unit_of_measure,
  updatedAt: row.updated_at
});

const mapPriceRow = (row: PriceRow): ProductPriceRecord => ({
  amountMinor: Number(row.amount_minor),
  createdAt: row.created_at,
  currencyCode: row.currency_code,
  effectiveFrom: row.effective_from,
  effectiveTo: row.effective_to,
  id: row.id,
  productId: row.product_id,
  storeId: row.store_id
});

const mapSearchRow = (row: ProductSearchRow): ProductSearchResult => ({
  amountMinor: row.amount_minor === null ? null : Number(row.amount_minor),
  availableQty: toNumber(row.on_hand_qty) - toNumber(row.reserved_qty),
  barcode: row.barcode,
  currencyCode: row.currency_code,
  id: row.id,
  name: row.name,
  onHandQty: toNumber(row.on_hand_qty),
  reservedQty: toNumber(row.reserved_qty),
  sku: row.sku,
  taxRateBps: row.tax_rate_bps,
  unitOfMeasure: row.unit_of_measure
});

export class PostgresCatalogRepository implements CatalogRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async createStore(input: CreateStoreInput, client?: PoolClient): Promise<StoreRecord> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<StoreRow>(
      `
        INSERT INTO stores (tenant_id, code, name)
        VALUES ($1, $2, $3)
        RETURNING id, tenant_id, code, name, status, created_at, updated_at
      `,
      [input.tenantId, input.code, input.name]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Store insert did not return a row.');
    }
    return mapStoreRow(row);
  }

  public async createTaxRate(
    input: CreateTaxRateInput,
    client?: PoolClient
  ): Promise<TaxRateRecord> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<TaxRateRow>(
      `
        INSERT INTO tax_rates (tenant_id, code, name, rate_bps, jurisdiction, inclusive)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING
          id,
          tenant_id,
          code,
          name,
          rate_bps,
          jurisdiction,
          inclusive,
          created_at,
          updated_at
      `,
      [
        input.tenantId,
        input.code,
        input.name,
        input.rateBps,
        input.jurisdiction,
        input.inclusive
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Tax rate insert did not return a row.');
    }
    return mapTaxRateRow(row);
  }

  public async findStoreById(
    tenantId: string,
    storeId: string,
    client?: PoolClient
  ): Promise<StoreRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<StoreRow>(
      `
        SELECT id, tenant_id, code, name, status, created_at, updated_at
        FROM stores
        WHERE tenant_id = $1 AND id = $2
      `,
      [tenantId, storeId]
    );

    return result.rows[0] ? mapStoreRow(result.rows[0]) : null;
  }

  public async findTaxRateById(
    tenantId: string,
    taxRateId: string,
    client?: PoolClient
  ): Promise<TaxRateRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<TaxRateRow>(
      `
        SELECT
          id,
          tenant_id,
          code,
          name,
          rate_bps,
          jurisdiction,
          inclusive,
          created_at,
          updated_at
        FROM tax_rates
        WHERE tenant_id = $1 AND id = $2
      `,
      [tenantId, taxRateId]
    );

    return result.rows[0] ? mapTaxRateRow(result.rows[0]) : null;
  }

  public async createProduct(
    input: CreateProductInput,
    client?: PoolClient
  ): Promise<ProductRecord> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<ProductRow>(
      `
        INSERT INTO products (
          tenant_id,
          sku,
          barcode,
          name,
          description,
          unit_of_measure,
          tax_rate_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING
          id,
          tenant_id,
          sku,
          barcode,
          name,
          description,
          unit_of_measure,
          status,
          tax_rate_id,
          created_at,
          updated_at
      `,
      [
        input.tenantId,
        input.sku,
        input.barcode,
        input.name,
        input.description,
        input.unitOfMeasure,
        input.taxRateId
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Product insert did not return a row.');
    }
    return mapProductRow(row);
  }

  public async createPrices(
    productId: string,
    prices: CreatePriceInput[],
    client?: PoolClient
  ): Promise<ProductPriceRecord[]> {
    const executor = client ?? this.database.pool;
    const inserted: ProductPriceRecord[] = [];

    for (const price of prices) {
      const result = await executor.query<PriceRow>(
        `
          INSERT INTO product_prices (product_id, store_id, currency_code, amount_minor)
          VALUES ($1, $2, $3, $4)
          RETURNING
            id,
            product_id,
            store_id,
            currency_code,
            amount_minor,
            effective_from,
            effective_to,
            created_at
        `,
        [productId, price.storeId, price.currencyCode, price.amountMinor]
      );

      const row = result.rows[0];
      if (!row) {
        throw new Error('Price insert did not return a row.');
      }
      inserted.push(mapPriceRow(row));
    }

    return inserted;
  }

  public async findProductById(
    tenantId: string,
    productId: string,
    client?: PoolClient
  ): Promise<ProductRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<ProductRow>(
      `
        SELECT
          id,
          tenant_id,
          sku,
          barcode,
          name,
          description,
          unit_of_measure,
          status,
          tax_rate_id,
          created_at,
          updated_at
        FROM products
        WHERE tenant_id = $1 AND id = $2
      `,
      [tenantId, productId]
    );

    return result.rows[0] ? mapProductRow(result.rows[0]) : null;
  }

  public async getProductDetail(
    tenantId: string,
    productId: string,
    storeId: string | null,
    currencyCode: string | null,
    client?: PoolClient
  ): Promise<ProductDetail | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<ProductDetailRow>(
      `
        SELECT
          products.id,
          products.sku,
          products.barcode,
          products.name,
          products.description,
          products.unit_of_measure,
          tax_rates.id AS tax_rate_id,
          tax_rates.code AS tax_rate_code,
          tax_rates.rate_bps AS tax_rate_bps,
          tax_rates.inclusive,
          price.currency_code,
          price.amount_minor::TEXT AS amount_minor,
          inventory_positions.on_hand_qty::TEXT AS on_hand_qty,
          inventory_positions.reserved_qty::TEXT AS reserved_qty
        FROM products
        JOIN tax_rates ON tax_rates.id = products.tax_rate_id
        LEFT JOIN LATERAL (
          SELECT currency_code, amount_minor
          FROM product_prices
          WHERE product_id = products.id
            AND ($3::UUID IS NULL OR store_id = $3 OR store_id IS NULL)
            AND ($4::CHAR(3) IS NULL OR currency_code = $4)
            AND (effective_to IS NULL OR effective_to > NOW())
          ORDER BY CASE WHEN store_id = $3 THEN 0 ELSE 1 END, effective_from DESC
          LIMIT 1
        ) price ON TRUE
        LEFT JOIN inventory_positions
          ON inventory_positions.product_id = products.id
         AND inventory_positions.store_id = COALESCE($3::UUID, inventory_positions.store_id)
        WHERE products.tenant_id = $1 AND products.id = $2
      `,
      [tenantId, productId, storeId, currencyCode]
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      ...mapSearchRow(row),
      description: row.description,
      taxInclusive: row.inclusive,
      taxRateCode: row.tax_rate_code,
      taxRateId: row.tax_rate_id
    };
  }

  public async searchProducts(
    input: SearchProductsInput,
    client?: PoolClient
  ): Promise<ProductSearchResult[]> {
    const executor = client ?? this.database.pool;
    const q = input.q ? `%${input.q}%` : null;
    const result = await executor.query<ProductSearchRow>(
      `
        SELECT
          products.id,
          products.sku,
          products.barcode,
          products.name,
          products.unit_of_measure,
          tax_rates.rate_bps AS tax_rate_bps,
          price.currency_code,
          price.amount_minor::TEXT AS amount_minor,
          inventory_positions.on_hand_qty::TEXT AS on_hand_qty,
          inventory_positions.reserved_qty::TEXT AS reserved_qty
        FROM products
        JOIN tax_rates ON tax_rates.id = products.tax_rate_id
        LEFT JOIN LATERAL (
          SELECT currency_code, amount_minor
          FROM product_prices
          WHERE product_id = products.id
            AND ($2::UUID IS NULL OR store_id = $2 OR store_id IS NULL)
            AND ($3::CHAR(3) IS NULL OR currency_code = $3)
            AND (effective_to IS NULL OR effective_to > NOW())
          ORDER BY CASE WHEN store_id = $2 THEN 0 ELSE 1 END, effective_from DESC
          LIMIT 1
        ) price ON TRUE
        LEFT JOIN inventory_positions
          ON inventory_positions.product_id = products.id
         AND ($2::UUID IS NOT NULL AND inventory_positions.store_id = $2)
        WHERE products.tenant_id = $1
          AND (
            $4::TEXT IS NULL
            OR products.name ILIKE $4
            OR products.sku = UPPER($5::TEXT)
          )
          AND ($6::TEXT IS NULL OR products.barcode = $6)
        ORDER BY products.name ASC
        LIMIT 50
      `,
      [
        input.tenantId,
        input.storeId,
        input.currencyCode,
        q,
        input.q,
        input.barcode
      ]
    );

    return result.rows.map((row) => mapSearchRow(row));
  }
}
