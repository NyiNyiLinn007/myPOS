CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE payment_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('stripe', 'psp-sim')),
  provider_token TEXT NOT NULL,
  customer_reference TEXT,
  reusable BOOLEAN NOT NULL DEFAULT TRUE,
  card_brand TEXT,
  card_last4 CHAR(4),
  exp_month INTEGER CHECK (exp_month IS NULL OR (exp_month BETWEEN 1 AND 12)),
  exp_year INTEGER CHECK (exp_year IS NULL OR exp_year BETWEEN 2000 AND 3000),
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX payment_tokens_tenant_provider_token_ux
ON payment_tokens (tenant_id, provider, provider_token);

CREATE INDEX payment_tokens_tenant_provider_ix
ON payment_tokens (tenant_id, provider, created_at DESC);

CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  order_id UUID NOT NULL,
  store_id UUID NOT NULL,
  payment_token_id UUID NOT NULL REFERENCES payment_tokens(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL CHECK (provider IN ('stripe', 'psp-sim')),
  provider_payment_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN (
      'authorized',
      'captured',
      'partially_refunded',
      'refunded',
      'voided',
      'failed',
      'chargeback_pending',
      'chargeback_won',
      'chargeback_lost'
    )
  ),
  capture_mode TEXT NOT NULL CHECK (capture_mode IN ('manual', 'automatic')),
  currency_code CHAR(3) NOT NULL,
  authorized_minor BIGINT NOT NULL CHECK (authorized_minor >= 0),
  captured_minor BIGINT NOT NULL DEFAULT 0 CHECK (captured_minor >= 0),
  refunded_minor BIGINT NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  last_failure_code TEXT,
  last_failure_message TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_by TEXT NOT NULL,
  authorization_idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT payments_captured_le_authorized_ck CHECK (captured_minor <= authorized_minor),
  CONSTRAINT payments_refunded_le_captured_ck CHECK (refunded_minor <= captured_minor)
);

CREATE UNIQUE INDEX payments_tenant_provider_authorize_idempotency_ux
ON payments (tenant_id, provider, authorization_idempotency_key);

CREATE UNIQUE INDEX payments_provider_payment_reference_ux
ON payments (provider, provider_payment_id);

CREATE INDEX payments_tenant_order_ix
ON payments (tenant_id, order_id, created_at DESC);

CREATE INDEX payments_tenant_status_ix
ON payments (tenant_id, status, created_at DESC);

CREATE TABLE payment_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  provider_operation_id TEXT,
  idempotency_key TEXT,
  operation_type TEXT NOT NULL CHECK (
    operation_type IN ('authorize', 'capture', 'refund', 'void', 'webhook', 'chargeback')
  ),
  status TEXT NOT NULL CHECK (status IN ('succeeded', 'failed', 'received')),
  amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (amount_minor >= 0),
  failure_code TEXT,
  failure_message TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX payment_operations_payment_type_idempotency_ux
ON payment_operations (payment_id, operation_type, idempotency_key)
WHERE idempotency_key IS NOT NULL;

CREATE INDEX payment_operations_payment_ix
ON payment_operations (payment_id, created_at ASC);

CREATE TABLE provider_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (provider IN ('stripe', 'psp-sim')),
  delivery_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX provider_webhook_events_provider_delivery_ux
ON provider_webhook_events (provider, delivery_id);

CREATE TABLE audit_log (
  sequence_no BIGSERIAL UNIQUE NOT NULL,
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID,
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'service', 'system', 'anonymous')),
  actor_id TEXT,
  action TEXT NOT NULL,
  payload JSONB NOT NULL,
  ip_address INET,
  user_agent TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  previous_checksum TEXT,
  checksum TEXT NOT NULL
);

CREATE INDEX audit_log_tenant_occurred_ix
ON audit_log (tenant_id, occurred_at DESC);

CREATE INDEX audit_log_action_occurred_ix
ON audit_log (action, occurred_at DESC);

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

CREATE TRIGGER payment_tokens_set_updated_at
BEFORE UPDATE ON payment_tokens
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER payments_set_updated_at
BEFORE UPDATE ON payments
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

CREATE TRIGGER payment_operations_no_update
BEFORE UPDATE ON payment_operations
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER payment_operations_no_delete
BEFORE DELETE ON payment_operations
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER provider_webhook_events_no_update
BEFORE UPDATE ON provider_webhook_events
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER provider_webhook_events_no_delete
BEFORE DELETE ON provider_webhook_events
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();
