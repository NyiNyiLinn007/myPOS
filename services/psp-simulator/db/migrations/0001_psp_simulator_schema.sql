CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE simulated_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_payment_id TEXT NOT NULL,
  merchant_order_id UUID NOT NULL,
  payment_token TEXT NOT NULL,
  capture_mode TEXT NOT NULL CHECK (capture_mode IN ('manual', 'automatic')),
  currency_code CHAR(3) NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('authorized', 'captured', 'partially_refunded', 'refunded', 'voided', 'failed')
  ),
  authorized_minor BIGINT NOT NULL CHECK (authorized_minor >= 0),
  captured_minor BIGINT NOT NULL DEFAULT 0 CHECK (captured_minor >= 0),
  refunded_minor BIGINT NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  scenario JSONB NOT NULL DEFAULT '{}'::JSONB,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  authorization_idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT simulated_payments_captured_le_authorized_ck CHECK (captured_minor <= authorized_minor),
  CONSTRAINT simulated_payments_refunded_le_captured_ck CHECK (refunded_minor <= captured_minor)
);

CREATE UNIQUE INDEX simulated_payments_provider_payment_ux
ON simulated_payments (provider_payment_id);

CREATE UNIQUE INDEX simulated_payments_authorization_idempotency_ux
ON simulated_payments (authorization_idempotency_key);

CREATE TABLE simulated_payment_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES simulated_payments(id) ON DELETE CASCADE,
  provider_operation_id TEXT NOT NULL,
  idempotency_key TEXT,
  operation_type TEXT NOT NULL CHECK (
    operation_type IN ('authorize', 'capture', 'refund', 'void', 'webhook_dispatch')
  ),
  status TEXT NOT NULL CHECK (status IN ('succeeded', 'failed', 'delivered')),
  amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (amount_minor >= 0),
  failure_code TEXT,
  failure_message TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX simulated_payment_operations_type_idempotency_ux
ON simulated_payment_operations (payment_id, operation_type, idempotency_key)
WHERE idempotency_key IS NOT NULL;

CREATE TABLE simulated_webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_payment_id TEXT NOT NULL REFERENCES simulated_payments(provider_payment_id) ON DELETE CASCADE,
  delivery_id TEXT NOT NULL,
  webhook_type TEXT NOT NULL CHECK (
    webhook_type IN (
      'payment.captured',
      'payment.refunded',
      'payment.voided',
      'chargeback.created',
      'chargeback.closed'
    )
  ),
  callback_url TEXT,
  delivery_status TEXT NOT NULL CHECK (delivery_status IN ('queued', 'delivered', 'failed')),
  response_status_code INTEGER,
  payload JSONB NOT NULL,
  headers JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX simulated_webhook_deliveries_delivery_id_ux
ON simulated_webhook_deliveries (delivery_id);

CREATE TABLE audit_log (
  sequence_no BIGSERIAL UNIQUE NOT NULL,
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('service', 'system', 'anonymous')),
  actor_id TEXT,
  action TEXT NOT NULL,
  payload JSONB NOT NULL,
  ip_address INET,
  user_agent TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  previous_checksum TEXT,
  checksum TEXT NOT NULL
);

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

CREATE INDEX outbox_events_pending_ix
ON outbox_events (status, available_at);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER simulated_payments_set_updated_at
BEFORE UPDATE ON simulated_payments
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_no_update
BEFORE UPDATE ON audit_log
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER audit_log_no_delete
BEFORE DELETE ON audit_log
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER simulated_payment_operations_no_update
BEFORE UPDATE ON simulated_payment_operations
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER simulated_payment_operations_no_delete
BEFORE DELETE ON simulated_payment_operations
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();
