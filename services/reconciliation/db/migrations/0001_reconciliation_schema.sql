CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE reconciliation_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  store_id UUID NOT NULL,
  business_date DATE NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('stripe', 'psp-sim')),
  currency_code CHAR(3) NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('closed', 'matched', 'needs_review')),
  expected_sale_count INTEGER NOT NULL DEFAULT 0 CHECK (expected_sale_count >= 0),
  expected_refund_count INTEGER NOT NULL DEFAULT 0 CHECK (expected_refund_count >= 0),
  expected_gross_minor BIGINT NOT NULL DEFAULT 0,
  expected_refund_minor BIGINT NOT NULL DEFAULT 0,
  expected_net_minor BIGINT NOT NULL DEFAULT 0,
  actual_sale_count INTEGER NOT NULL DEFAULT 0 CHECK (actual_sale_count >= 0),
  actual_refund_count INTEGER NOT NULL DEFAULT 0 CHECK (actual_refund_count >= 0),
  actual_gross_minor BIGINT NOT NULL DEFAULT 0,
  actual_refund_minor BIGINT NOT NULL DEFAULT 0,
  actual_net_minor BIGINT NOT NULL DEFAULT 0,
  discrepancy_count INTEGER NOT NULL DEFAULT 0 CHECK (discrepancy_count >= 0),
  closed_by TEXT NOT NULL,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  matched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX reconciliation_batches_tenant_store_date_provider_ux
ON reconciliation_batches (tenant_id, store_id, business_date, provider);

CREATE INDEX reconciliation_batches_tenant_status_date_ix
ON reconciliation_batches (tenant_id, status, business_date DESC);

CREATE TABLE expected_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES reconciliation_batches(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL,
  order_id UUID NOT NULL,
  provider_payment_id TEXT NOT NULL,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('sale', 'refund')),
  currency_code CHAR(3) NOT NULL,
  gross_minor BIGINT NOT NULL CHECK (gross_minor >= 0),
  fee_minor BIGINT NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
  net_minor BIGINT NOT NULL CHECK (net_minor >= 0),
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX expected_transactions_batch_provider_payment_type_ux
ON expected_transactions (batch_id, provider_payment_id, transaction_type);

CREATE TABLE settlement_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES reconciliation_batches(id) ON DELETE CASCADE,
  import_key TEXT NOT NULL,
  entry_count INTEGER NOT NULL CHECK (entry_count >= 0),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX settlement_imports_batch_import_key_ux
ON settlement_imports (batch_id, import_key);

CREATE TABLE settlement_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES reconciliation_batches(id) ON DELETE CASCADE,
  import_id UUID NOT NULL REFERENCES settlement_imports(id) ON DELETE CASCADE,
  external_settlement_id TEXT NOT NULL,
  provider_payment_id TEXT,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('sale', 'refund', 'chargeback', 'fee_adjustment')),
  currency_code CHAR(3) NOT NULL,
  gross_minor BIGINT NOT NULL CHECK (gross_minor >= 0),
  fee_minor BIGINT NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
  net_minor BIGINT NOT NULL CHECK (net_minor >= 0),
  settled_at TIMESTAMPTZ NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX settlement_entries_batch_external_id_ux
ON settlement_entries (batch_id, external_settlement_id);

CREATE INDEX settlement_entries_batch_provider_payment_ix
ON settlement_entries (batch_id, provider_payment_id, entry_type);

CREATE TABLE reconciliation_discrepancies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES reconciliation_batches(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (
    type IN ('missing_settlement', 'unexpected_settlement', 'amount_mismatch', 'chargeback')
  ),
  status TEXT NOT NULL CHECK (status IN ('open', 'resolved', 'ignored')) DEFAULT 'open',
  payment_id UUID,
  provider_payment_id TEXT,
  currency_code CHAR(3),
  expected_net_minor BIGINT,
  actual_net_minor BIGINT,
  detail TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  resolution_note TEXT,
  resolved_by TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX reconciliation_discrepancies_batch_status_ix
ON reconciliation_discrepancies (batch_id, status, created_at ASC);

CREATE TABLE reconciliation_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL UNIQUE REFERENCES reconciliation_batches(id) ON DELETE CASCADE,
  expected_sale_count INTEGER NOT NULL CHECK (expected_sale_count >= 0),
  actual_sale_count INTEGER NOT NULL CHECK (actual_sale_count >= 0),
  expected_refund_count INTEGER NOT NULL CHECK (expected_refund_count >= 0),
  actual_refund_count INTEGER NOT NULL CHECK (actual_refund_count >= 0),
  expected_net_minor BIGINT NOT NULL,
  actual_net_minor BIGINT NOT NULL,
  discrepancy_count INTEGER NOT NULL CHECK (discrepancy_count >= 0),
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

CREATE TRIGGER reconciliation_batches_set_updated_at
BEFORE UPDATE ON reconciliation_batches
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER reconciliation_discrepancies_set_updated_at
BEFORE UPDATE ON reconciliation_discrepancies
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER expected_transactions_no_update
BEFORE UPDATE ON expected_transactions
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER expected_transactions_no_delete
BEFORE DELETE ON expected_transactions
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER settlement_imports_no_update
BEFORE UPDATE ON settlement_imports
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER settlement_imports_no_delete
BEFORE DELETE ON settlement_imports
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER settlement_entries_no_update
BEFORE UPDATE ON settlement_entries
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER settlement_entries_no_delete
BEFORE DELETE ON settlement_entries
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER reconciliation_snapshots_no_update
BEFORE UPDATE ON reconciliation_snapshots
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER reconciliation_snapshots_no_delete
BEFORE DELETE ON reconciliation_snapshots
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
