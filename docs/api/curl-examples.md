# cURL Examples

The examples below use the API gateway for most business flows and rely on the development header path enabled in local environments. For direct OAuth testing, call the auth service examples at the bottom of this document.

## Common shell variables

```bash
export GATEWAY_URL="http://localhost:4000"
export AUTH_URL="http://localhost:4001"
export EDGE_URL="http://127.0.0.1:4107"
export TENANT_ID="11111111-1111-1111-1111-111111111111"
export DEV_SUB="cashier.demo"
export DEV_ROLES="tenant_admin,store_manager,cashier"
export DEV_SCOPES="gateway:read,catalog:read,catalog:write,inventory:read,inventory:write,orders:read,orders:write,payments:read,payments:write,reconciliation:read,reconciliation:write,notifications:read,notifications:write"
```

Common dev auth headers:

```bash
-H "x-dev-tenant-id: ${TENANT_ID}" \
-H "x-dev-sub: ${DEV_SUB}" \
-H "x-dev-token-type: user" \
-H "x-dev-roles: ${DEV_ROLES}" \
-H "x-dev-scopes: ${DEV_SCOPES}"
```

## Health and gateway metadata

```bash
curl -s "${GATEWAY_URL}/health/ready"

curl -s "${GATEWAY_URL}/api/v1/gateway/upstreams" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}"
```

## Catalog setup

Create a store:

```bash
STORE_JSON=$(curl -s "${GATEWAY_URL}/api/v1/catalog/stores" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d '{"code":"main-lane","name":"Main Lane"}')

STORE_ID=$(echo "${STORE_JSON}" | jq -r '.id')
echo "STORE_ID=${STORE_ID}"
```

Create a tax rate:

```bash
TAX_JSON=$(curl -s "${GATEWAY_URL}/api/v1/catalog/tax-rates" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d '{"code":"std","name":"Standard Tax","rateBps":500,"inclusive":false}')

TAX_RATE_ID=$(echo "${TAX_JSON}" | jq -r '.id')
echo "TAX_RATE_ID=${TAX_RATE_ID}"
```

Create a product with initial stock:

```bash
PRODUCT_JSON=$(curl -s "${GATEWAY_URL}/api/v1/catalog/products" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d "{
    \"sku\":\"coffee-001\",
    \"barcode\":\"100000000001\",
    \"name\":\"House Coffee\",
    \"description\":\"12oz brewed coffee\",
    \"unitOfMeasure\":\"cup\",
    \"taxRateId\":\"${TAX_RATE_ID}\",
    \"prices\":[{\"currencyCode\":\"MMK\",\"amountMinor\":4500,\"storeId\":\"${STORE_ID}\"}],
    \"initialStock\":{\"storeId\":\"${STORE_ID}\",\"quantity\":100}
  }")

PRODUCT_ID=$(echo "${PRODUCT_JSON}" | jq -r '.id')
echo "PRODUCT_ID=${PRODUCT_ID}"
```

Search products:

```bash
curl -s "${GATEWAY_URL}/api/v1/catalog/products/search?storeId=${STORE_ID}&currencyCode=MMK&q=coffee" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}"
```

## Sale flow

Create a draft order:

```bash
ORDER_JSON=$(curl -s "${GATEWAY_URL}/api/v1/orders" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d "{
    \"currencyCode\":\"MMK\",
    \"note\":\"Walk-up checkout\",
    \"storeId\":\"${STORE_ID}\"
  }")

ORDER_ID=$(echo "${ORDER_JSON}" | jq -r '.id')
echo "ORDER_ID=${ORDER_ID}"
```

Replace order lines:

```bash
curl -s "${GATEWAY_URL}/api/v1/orders/${ORDER_ID}/lines" \
  -X PUT \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d "{
    \"lines\":[
      {
        \"productId\":\"${PRODUCT_ID}\",
        \"productName\":\"House Coffee\",
        \"quantity\":1,
        \"sku\":\"coffee-001\",
        \"taxRateBps\":500,
        \"unitPriceMinor\":4500,
        \"metadata\":{\"channel\":\"counter\"}
      }
    ]
  }"
```

Submit the order:

```bash
curl -s "${GATEWAY_URL}/api/v1/orders/${ORDER_ID}/submit" \
  -X POST \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}"
```

Register a tokenized payment reference:

```bash
TOKEN_JSON=$(curl -s "${GATEWAY_URL}/api/v1/payment-tokens" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d '{
    "provider":"psp-sim",
    "providerToken":"sim_tok_demo_sale"
  }')

PAYMENT_TOKEN_ID=$(echo "${TOKEN_JSON}" | jq -r '.id')
echo "PAYMENT_TOKEN_ID=${PAYMENT_TOKEN_ID}"
```

Authorize:

```bash
PAYMENT_JSON=$(curl -s "${GATEWAY_URL}/api/v1/payments/authorizations" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d "{
    \"amountMinor\":4725,
    \"captureMode\":\"manual\",
    \"currencyCode\":\"MMK\",
    \"idempotencyKey\":\"sale-authorize-001\",
    \"orderId\":\"${ORDER_ID}\",
    \"paymentTokenId\":\"${PAYMENT_TOKEN_ID}\",
    \"provider\":\"psp-sim\",
    \"storeId\":\"${STORE_ID}\"
  }")

PAYMENT_ID=$(echo "${PAYMENT_JSON}" | jq -r '.id')
PROVIDER_PAYMENT_ID=$(echo "${PAYMENT_JSON}" | jq -r '.providerPaymentId')
echo "PAYMENT_ID=${PAYMENT_ID}"
echo "PROVIDER_PAYMENT_ID=${PROVIDER_PAYMENT_ID}"
```

Record the order authorization:

```bash
curl -s "${GATEWAY_URL}/api/v1/orders/${ORDER_ID}/payments/authorize" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d "{
    \"amountMinor\":4725,
    \"idempotencyKey\":\"order-authorize-001\",
    \"provider\":\"psp-sim\",
    \"providerPaymentId\":\"${PROVIDER_PAYMENT_ID}\"
  }"
```

Capture and record capture:

```bash
curl -s "${GATEWAY_URL}/api/v1/payments/${PAYMENT_ID}/capture" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d '{"amountMinor":4725,"idempotencyKey":"sale-capture-001"}'

curl -s "${GATEWAY_URL}/api/v1/orders/${ORDER_ID}/payments/capture" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d "{
    \"amountMinor\":4725,
    \"idempotencyKey\":\"order-capture-001\",
    \"provider\":\"psp-sim\",
    \"providerPaymentId\":\"${PROVIDER_PAYMENT_ID}\"
  }"
```

Refund and record refund:

```bash
curl -s "${GATEWAY_URL}/api/v1/payments/${PAYMENT_ID}/refunds" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d '{"amountMinor":4725,"idempotencyKey":"sale-refund-001","reason":"customer_request"}'

curl -s "${GATEWAY_URL}/api/v1/orders/${ORDER_ID}/payments/refund" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d "{
    \"amountMinor\":4725,
    \"idempotencyKey\":\"order-refund-001\",
    \"provider\":\"psp-sim\",
    \"providerPaymentId\":\"${PROVIDER_PAYMENT_ID}\",
    \"reason\":\"customer_request\"
  }"
```

## Reconciliation

```bash
BATCH_JSON=$(curl -s "${GATEWAY_URL}/api/v1/reconciliation/batches" \
  -X POST \
  -H "content-type: application/json" \
  -H "x-dev-tenant-id: ${TENANT_ID}" \
  -H "x-dev-sub: ${DEV_SUB}" \
  -H "x-dev-token-type: user" \
  -H "x-dev-roles: ${DEV_ROLES}" \
  -H "x-dev-scopes: ${DEV_SCOPES}" \
  -d "{
    \"businessDate\":\"2026-03-09\",
    \"currencyCode\":\"MMK\",
    \"provider\":\"psp-sim\",
    \"storeId\":\"${STORE_ID}\",
    \"expectedTransactions\":[
      {
        \"currencyCode\":\"MMK\",
        \"feeMinor\":0,
        \"grossMinor\":4725,
        \"netMinor\":4725,
        \"orderId\":\"${ORDER_ID}\",
        \"paymentId\":\"${PAYMENT_ID}\",
        \"providerPaymentId\":\"${PROVIDER_PAYMENT_ID}\",
        \"transactionType\":\"sale\"
      }
    ]
  }")

BATCH_ID=$(echo "${BATCH_JSON}" | jq -r '.id')
echo "BATCH_ID=${BATCH_ID}"
```

## Edge connector

Pair a browser client:

```bash
PAIR_JSON=$(curl -s "${EDGE_URL}/api/v1/pairings" \
  -X POST \
  -H "content-type: application/json" \
  -d '{
    "clientName":"Cashier Chrome",
    "pairingCode":"local-pairing-code-change-me",
    "allowedOrigins":["http://localhost:4173"],
    "scopes":["devices:read","audit:read"]
  }')

CLIENT_TOKEN=$(echo "${PAIR_JSON}" | jq -r '.clientToken')
```

Create a short-lived session:

```bash
curl -s "${EDGE_URL}/api/v1/sessions" \
  -X POST \
  -H "content-type: application/json" \
  -d "{
    \"clientToken\":\"${CLIENT_TOKEN}\"
  }"
```

## Direct auth service flow

Bootstrap a tenant:

```bash
curl -s "${AUTH_URL}/api/v1/tenants/bootstrap" \
  -X POST \
  -H "content-type: application/json" \
  -d '{
    "tenantName":"Demo Retail",
    "tenantSlug":"demo-retail",
    "adminEmail":"admin@demo-retail.local",
    "adminPassword":"ReplaceThisWithAStrongPassword123!",
    "givenName":"Demo",
    "familyName":"Admin"
  }'
```

Request an access token:

```bash
curl -s "${AUTH_URL}/api/v1/oauth/token" \
  -X POST \
  -H "content-type: application/x-www-form-urlencoded" \
  --data-urlencode "grant_type=password" \
  --data-urlencode "username=admin@demo-retail.local" \
  --data-urlencode "password=ReplaceThisWithAStrongPassword123!" \
  --data-urlencode "tenant_slug=demo-retail"
```
