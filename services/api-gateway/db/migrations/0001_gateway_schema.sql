CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE gateway_request_audit (
  sequence_no BIGSERIAL UNIQUE NOT NULL,
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id TEXT NOT NULL,
  tenant_id UUID,
  principal_sub TEXT,
  upstream_service TEXT NOT NULL,
  method TEXT NOT NULL,
  route_path TEXT NOT NULL,
  upstream_url TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  response_headers JSONB NOT NULL DEFAULT '{}'::JSONB,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  previous_checksum TEXT,
  checksum TEXT NOT NULL
);

CREATE INDEX gateway_request_audit_occurred_ix
ON gateway_request_audit (occurred_at DESC);

CREATE INDEX gateway_request_audit_request_ix
ON gateway_request_audit (request_id, occurred_at DESC);

CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER gateway_request_audit_no_update
BEFORE UPDATE ON gateway_request_audit
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER gateway_request_audit_no_delete
BEFORE DELETE ON gateway_request_audit
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();
