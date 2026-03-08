export interface DomainEvent {
  type: string;
  aggregateId: string;
  tenantId: string;
  occurredAt: string;
  payload: Record<string, unknown>;
}
