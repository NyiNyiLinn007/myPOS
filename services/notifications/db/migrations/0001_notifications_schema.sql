CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE notification_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('webhook')),
  event_patterns JSONB NOT NULL,
  callback_url TEXT NOT NULL,
  signing_secret_encrypted TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT NOT NULL,
  last_delivery_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX notification_subscriptions_tenant_name_ux
ON notification_subscriptions (tenant_id, name);

CREATE INDEX notification_subscriptions_tenant_active_ix
ON notification_subscriptions (tenant_id, active, created_at ASC);

CREATE TABLE notification_event_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  source_service TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  subject_id TEXT,
  payload JSONB NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX notification_event_receipts_tenant_source_event_ux
ON notification_event_receipts (tenant_id, source_service, event_id);

CREATE INDEX notification_event_receipts_tenant_type_created_ix
ON notification_event_receipts (tenant_id, event_type, created_at DESC);

CREATE TABLE notification_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_receipt_id UUID NOT NULL REFERENCES notification_event_receipts(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES notification_subscriptions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'delivered', 'failed')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_response_status_code INTEGER,
  last_error TEXT,
  next_attempt_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX notification_deliveries_receipt_subscription_ux
ON notification_deliveries (event_receipt_id, subscription_id);

CREATE INDEX notification_deliveries_status_next_attempt_ix
ON notification_deliveries (status, next_attempt_at);

CREATE TABLE notification_delivery_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id UUID NOT NULL REFERENCES notification_deliveries(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  response_status_code INTEGER,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX notification_delivery_attempts_delivery_ix
ON notification_delivery_attempts (delivery_id, created_at ASC);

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

CREATE TRIGGER notification_subscriptions_set_updated_at
BEFORE UPDATE ON notification_subscriptions
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER notification_deliveries_set_updated_at
BEFORE UPDATE ON notification_deliveries
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER notification_event_receipts_no_update
BEFORE UPDATE ON notification_event_receipts
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER notification_event_receipts_no_delete
BEFORE DELETE ON notification_event_receipts
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER notification_delivery_attempts_no_update
BEFORE UPDATE ON notification_delivery_attempts
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER notification_delivery_attempts_no_delete
BEFORE DELETE ON notification_delivery_attempts
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER audit_log_no_update
BEFORE UPDATE ON audit_log
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER audit_log_no_delete
BEFORE DELETE ON audit_log
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();
