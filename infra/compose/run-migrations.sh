#!/bin/sh
set -eu

wait_for_database() {
  name="$1"
  url="$2"

  until psql "$url" -c 'SELECT 1' >/dev/null 2>&1; do
    echo "Waiting for ${name} database..."
    sleep 2
  done
}

apply_migration() {
  name="$1"
  url="$2"
  file="$3"

  echo "Applying ${file} to ${name}"
  psql "$url" -v ON_ERROR_STOP=1 -f "$file"
}

wait_for_database gateway "$GATEWAY_DATABASE_URL"
wait_for_database auth "$AUTH_DATABASE_URL"
wait_for_database catalog "$CATALOG_DATABASE_URL"
wait_for_database orders "$ORDERS_DATABASE_URL"
wait_for_database payments "$PAYMENTS_DATABASE_URL"
wait_for_database psp-simulator "$PSP_SIMULATOR_DATABASE_URL"
wait_for_database reconciliation "$RECONCILIATION_DATABASE_URL"
wait_for_database notifications "$NOTIFICATIONS_DATABASE_URL"
wait_for_database edge "$EDGE_DATABASE_URL"

apply_migration gateway "$GATEWAY_DATABASE_URL" "/migrations/api-gateway/0001_gateway_schema.sql"
apply_migration auth "$AUTH_DATABASE_URL" "/migrations/auth/0001_auth_schema.sql"
apply_migration catalog "$CATALOG_DATABASE_URL" "/migrations/catalog/0001_catalog_schema.sql"
apply_migration orders "$ORDERS_DATABASE_URL" "/migrations/orders/0001_orders_schema.sql"
apply_migration payments "$PAYMENTS_DATABASE_URL" "/migrations/payments/0001_payments_schema.sql"
apply_migration psp-simulator "$PSP_SIMULATOR_DATABASE_URL" "/migrations/psp-simulator/0001_psp_simulator_schema.sql"
apply_migration reconciliation "$RECONCILIATION_DATABASE_URL" "/migrations/reconciliation/0001_reconciliation_schema.sql"
apply_migration notifications "$NOTIFICATIONS_DATABASE_URL" "/migrations/notifications/0001_notifications_schema.sql"
apply_migration edge "$EDGE_DATABASE_URL" "/migrations/edge-connector/0001_edge_connector_schema.sql"

echo "All migrations applied."
