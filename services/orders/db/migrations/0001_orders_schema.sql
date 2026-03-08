CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  store_id UUID NOT NULL,
  order_number TEXT NOT NULL,
  reservation_key TEXT,
  status TEXT NOT NULL CHECK (
    status IN ('draft', 'awaiting_payment', 'authorized', 'completed', 'cancelled', 'refunded')
  ),
  currency_code CHAR(3) NOT NULL,
  subtotal_minor BIGINT NOT NULL DEFAULT 0,
  tax_total_minor BIGINT NOT NULL DEFAULT 0,
  total_minor BIGINT NOT NULL DEFAULT 0,
  note TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX orders_tenant_order_number_ux ON orders (tenant_id, order_number);
CREATE UNIQUE INDEX orders_tenant_reservation_key_ux ON orders (tenant_id, reservation_key) WHERE reservation_key IS NOT NULL;
CREATE INDEX orders_tenant_status_ix ON orders (tenant_id, status, created_at DESC);

CREATE TABLE order_line_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  product_id UUID NOT NULL,
  sku TEXT NOT NULL,
  product_name TEXT NOT NULL,
  quantity NUMERIC(18, 3) NOT NULL CHECK (quantity > 0),
  unit_price_minor BIGINT NOT NULL CHECK (unit_price_minor >= 0),
  tax_rate_bps INTEGER NOT NULL CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 100000),
  line_subtotal_minor BIGINT NOT NULL,
  line_tax_minor BIGINT NOT NULL,
  line_total_minor BIGINT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX order_line_items_order_line_no_ux ON order_line_items (order_id, line_no);
CREATE INDEX order_line_items_order_id_ix ON order_line_items (order_id);

CREATE TABLE payment_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_payment_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  payment_type TEXT NOT NULL CHECK (
    payment_type IN ('authorization', 'capture', 'refund', 'void')
  ),
  status TEXT NOT NULL CHECK (
    status IN ('pending', 'authorized', 'captured', 'failed', 'voided', 'refunded')
  ),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  failure_code TEXT,
  failure_message TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX payment_attempts_order_idempotency_ux ON payment_attempts (order_id, idempotency_key);
CREATE INDEX payment_attempts_order_ix ON payment_attempts (order_id, created_at DESC);
CREATE INDEX payment_attempts_provider_ix ON payment_attempts (provider, provider_payment_id);

CREATE TABLE order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  previous_status TEXT,
  next_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'service', 'system')),
  actor_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX order_status_history_order_ix ON order_status_history (order_id, created_at DESC);

CREATE TABLE outbox_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic TEXT NOT NULL,
  event_key TEXT NOT NULL,
  payload JSONB NOT NULL,
  headers JSONB NOT NULL DEFAULT '{}'::JSONB,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'failed')),
  available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ,
  error_message TEXT
);

CREATE INDEX outbox_events_pending_ix ON outbox_events (status, available_at);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER orders_set_updated_at
BEFORE UPDATE ON orders
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER payment_attempts_set_updated_at
BEFORE UPDATE ON payment_attempts
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();
