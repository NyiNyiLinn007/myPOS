export type TokenType = 'user' | 'service';
export type ActorType = 'user' | 'service' | 'system' | 'anonymous';
export type NotificationChannel = 'webhook';
export type NotificationDeliveryStatus = 'queued' | 'delivered' | 'failed';

export interface NotificationsPrincipal {
  sub: string;
  tenantId: string;
  roles: string[];
  scopes: string[];
  tokenType: TokenType;
}

export interface AuditLogInput {
  tenantId: string | null;
  aggregateType: string;
  aggregateId: string | null;
  actorType: ActorType;
  actorId: string | null;
  action: string;
  payload: Record<string, unknown>;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface OutboxEventInput {
  topic: string;
  eventKey: string;
  payload: Record<string, unknown>;
  headers?: Record<string, unknown> | undefined;
}

export interface NotificationSubscriptionRecord {
  id: string;
  tenantId: string;
  name: string;
  channel: NotificationChannel;
  eventPatterns: string[];
  callbackUrl: string;
  active: boolean;
  createdBy: string;
  lastDeliveryAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationSubscriptionInternalRecord extends NotificationSubscriptionRecord {
  signingSecretEncrypted: string | null;
}

export interface NotificationEventReceiptRecord {
  id: string;
  tenantId: string;
  sourceService: string;
  eventId: string;
  eventType: string;
  subjectId: string | null;
  payload: Record<string, unknown>;
  occurredAt: Date;
  createdAt: Date;
}

export interface NotificationDeliveryRecord {
  id: string;
  eventReceiptId: string;
  subscriptionId: string;
  eventType: string;
  status: NotificationDeliveryStatus;
  attemptCount: number;
  lastResponseStatusCode: number | null;
  lastError: string | null;
  nextAttemptAt: Date | null;
  deliveredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationDeliveryAttemptRecord {
  id: string;
  deliveryId: string;
  attemptNumber: number;
  responseStatusCode: number | null;
  errorMessage: string | null;
  createdAt: Date;
}

export interface NotificationDispatchResult {
  status: NotificationDeliveryStatus;
  responseStatusCode: number | null;
  errorMessage: string | null;
  deliveredAt: Date | null;
  nextAttemptAt: Date | null;
}

export interface NotificationEventInput {
  sourceService: string;
  eventId: string;
  eventType: string;
  subjectId: string | null;
  occurredAt: Date;
  payload: Record<string, unknown>;
}

export interface NotificationDeliveryView {
  receipt: NotificationEventReceiptRecord;
  deliveries: NotificationDeliveryRecord[];
}

export const normalizeEventPattern = (value: string): string => value.trim();

export const matchesEventPattern = (pattern: string, eventType: string): boolean => {
  if (pattern === '*') {
    return true;
  }

  if (pattern.endsWith('*')) {
    return eventType.startsWith(pattern.slice(0, -1));
  }

  return pattern === eventType;
};

export const hasMatchingEventPattern = (patterns: string[], eventType: string): boolean =>
  patterns.some((pattern) => matchesEventPattern(pattern, eventType));
