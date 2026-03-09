export type GatewayTokenType = 'user' | 'service';
export type UpstreamServiceName =
  | 'auth'
  | 'catalog'
  | 'orders'
  | 'payments'
  | 'reconciliation'
  | 'notifications';

export interface GatewayPrincipal {
  sub: string;
  tenantId: string;
  roles: string[];
  scopes: string[];
  tokenType: GatewayTokenType;
}

export interface RouteDefinition {
  pathPrefix: string;
  service: UpstreamServiceName;
  authRequired: boolean;
  description: string;
}

export interface GatewayAuditInput {
  requestId: string;
  tenantId: string | null;
  principalSub: string | null;
  upstreamService: UpstreamServiceName;
  method: string;
  routePath: string;
  upstreamUrl: string;
  statusCode: number;
  durationMs: number;
  responseHeaders: Record<string, string>;
}

export interface GatewayAuditRecord extends GatewayAuditInput {
  eventId: string;
  occurredAt: Date;
  previousChecksum: string | null;
  checksum: string;
}

export interface ProxyRequestInput {
  requestId: string;
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string | Buffer | Record<string, unknown> | unknown[] | undefined;
  principal: GatewayPrincipal | null;
}

export interface HttpResponsePayload {
  statusCode: number;
  headers: Record<string, string>;
  body: Buffer;
  durationMs: number;
}

export interface UpstreamHealthResult {
  service: UpstreamServiceName;
  url: string;
  healthy: boolean;
  statusCode: number | null;
  latencyMs: number | null;
}
