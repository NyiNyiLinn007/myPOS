CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE edge_clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workstation_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  allowed_origins JSONB NOT NULL DEFAULT '[]'::JSONB,
  scopes JSONB NOT NULL DEFAULT '[]'::JSONB,
  token_hash TEXT NOT NULL,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX edge_clients_workstation_name_ux
ON edge_clients (workstation_id, client_name);

CREATE UNIQUE INDEX edge_clients_token_hash_ux
ON edge_clients (token_hash);

CREATE TABLE edge_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES edge_clients(id) ON DELETE CASCADE,
  session_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX edge_sessions_client_expiry_ix
ON edge_sessions (client_id, expires_at DESC);

CREATE TABLE edge_command_audit (
  sequence_no BIGSERIAL UNIQUE NOT NULL,
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES edge_clients(id),
  session_id UUID REFERENCES edge_sessions(id),
  command_name TEXT NOT NULL,
  device_type TEXT NOT NULL,
  device_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'rejected')),
  request_payload JSONB NOT NULL,
  response_payload JSONB,
  error_code TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  previous_checksum TEXT,
  checksum TEXT NOT NULL
);

CREATE INDEX edge_command_audit_occurred_ix
ON edge_command_audit (occurred_at DESC);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER edge_clients_set_updated_at
BEFORE UPDATE ON edge_clients
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER edge_command_audit_no_update
BEFORE UPDATE ON edge_command_audit
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER edge_command_audit_no_delete
BEFORE DELETE ON edge_command_audit
FOR EACH ROW
EXECUTE FUNCTION prevent_append_only_mutation();
