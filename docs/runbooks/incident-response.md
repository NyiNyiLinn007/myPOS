# Incident Response Runbook

## Scope

This runbook covers cashier-impacting incidents, payment degradation, queue backlog, webhook failures, reconciliation mismatches, and edge connector failures in the `enterprise-pos` deployment.

## Severity guide

- `SEV-1`: checkout unavailable across multiple lanes or payment capture correctness is at risk.
- `SEV-2`: partial degradation, elevated payment failures, or reconciliation lag with manual workaround available.
- `SEV-3`: localized workstation or edge device issue with business workaround available.

## Initial triage

1. Confirm customer impact: lane blocked, payment retries, delayed receipts, or reporting lag.
2. Check service health endpoints:
   - gateway: `GET /health/ready`
   - auth, catalog, orders, payments, reconciliation, notifications, edge-connector: `GET /health/ready`
3. Open dashboards:
   - Grafana KPI dashboard
   - Prometheus alert state
   - Jaeger traces for recent checkout paths
4. Check recent deploys:
   - GitHub Actions `CI`, `CD Canary`, and cluster rollout status
5. Identify whether the issue is:
   - gateway or service availability
   - PSP or webhook path failure
   - event backlog
   - local workstation edge issue

## Standard commands

### Compose environment

```bash
docker compose -f infra/compose/docker-compose.yml ps
docker compose -f infra/compose/docker-compose.yml logs api-gateway payments orders
docker compose -f infra/compose/docker-compose.yml logs rabbitmq prometheus grafana
```

### Kubernetes

```bash
kubectl get pods -n enterprise-pos
kubectl get ingress -n enterprise-pos
kubectl logs deployment/api-gateway -n enterprise-pos --tail=200
kubectl logs deployment/payments -n enterprise-pos --tail=200
kubectl rollout status deployment/api-gateway -n enterprise-pos
kubectl rollout status deployment/orders -n enterprise-pos
kubectl rollout status deployment/payments -n enterprise-pos
```

## Scenario: payment authorization or capture failures spike

### Signals

- `PaymentFailureRateElevated` alert fires.
- `payments_operations_total{outcome!="success"}` rises.
- Checkout errors cluster around authorization or capture requests.

### Actions

1. Inspect payment-service logs for provider and idempotency errors.
2. Verify PSP simulator or Stripe upstream reachability.
3. Confirm webhook verification secrets and provider credentials were not rotated incorrectly.
4. If Stripe is impacted, route affected environments to simulator only for non-production validation and pause production deploys.
5. If only capture is failing, stop automated closeout flows until payment correctness is confirmed.
6. Use payment and order audit logs to identify transactions requiring manual follow-up.

### Recovery

- Re-run capture or refund only with fresh idempotency keys.
- Reconcile provider dashboard state against `payments` and `orders` records before replaying operations.

## Scenario: queue backlog grows or notifications stall

### Signals

- `QueueBacklogGrowing` alert fires.
- RabbitMQ metrics show increasing ready messages.
- Notifications or downstream reconciliations are delayed.

### Actions

1. Inspect RabbitMQ queue depth and consumer availability.
2. Verify notifications and reconciliation consumers are healthy.
3. Look for poison messages or repeated delivery failures in notifications audit tables.
4. Scale the affected deployment up if resource saturation is visible.
5. Pause nonessential fan-out if checkout latency is being affected indirectly.

### Recovery

- Retry failed deliveries through the notifications retry endpoint.
- Drain backlog after confirming downstream endpoints are healthy.

## Scenario: edge connector unavailable on a workstation

### Signals

- UI edge status shows standby or unreachable.
- Browser printing fallback works, but local device features are degraded.
- Pairing or session requests fail locally.

### Actions

1. Confirm the local edge connector process is running.
2. Check `GET /health/ready` on the local edge service.
3. Re-pair the browser client if tokens expired or scopes changed.
4. Validate `EDGE_PAIRING_CODE`, token pepper, and workstation ID configuration.
5. If only hardware drivers are impacted, switch the lane to browser print fallback and manual cash handling procedures if needed.

### Recovery

- Recreate a pairing and a session.
- Restart the edge connector service on the workstation.
- If a driver issue is isolated, keep the lane in degraded mode and swap hardware if possible.

## Scenario: reconciliation mismatch after store close

### Signals

- Batch discrepancy counts increase.
- Imported settlement lines do not match expected transactions.

### Actions

1. Fetch the affected batch and discrepancy details.
2. Verify whether missing provider lines are still in settlement delay windows.
3. Compare provider payment IDs in the batch against payments audit records.
4. Confirm refunds, voids, and chargebacks were ingested before marking discrepancies resolved.
5. Escalate to finance or store operations before force-resolving unexplained variances.

### Recovery

- Re-import settlement lines if the provider file or webhook feed was incomplete.
- Mark discrepancies resolved or ignored only with an explicit note and audit trail.

## Scenario: bad deployment

### Signals

- Error rate or latency changes immediately after rollout.
- New pods start but readiness never stabilizes.

### Actions

1. Stop promotion in the `CD Canary` workflow.
2. Review recent image tag, rendered manifests, and deployment diffs.
3. Roll back the impacted deployment:

```bash
kubectl rollout undo deployment/api-gateway -n enterprise-pos
kubectl rollout undo deployment/orders -n enterprise-pos
kubectl rollout undo deployment/payments -n enterprise-pos
kubectl rollout undo deployment/pos-ui -n enterprise-pos
```

4. Validate readiness and error-rate recovery before resuming traffic promotion.

## Evidence to preserve

- Request IDs from gateway and service logs
- Payment IDs, provider payment IDs, order IDs, and batch IDs
- Grafana screenshots or exported query results
- Relevant Jaeger traces
- Deployment SHA and rollout window

## Escalation

- Security or token leakage suspicion: notify security responders immediately and rotate secrets.
- Payment correctness uncertainty: treat as `SEV-1` until proven otherwise.
- Multi-lane edge outage at a store: involve field support and store operations together.
