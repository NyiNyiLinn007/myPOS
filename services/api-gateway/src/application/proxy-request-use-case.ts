import { badRequest, notFound } from '../domain/errors';
import type { GatewayPrincipal, HttpResponsePayload, ProxyRequestInput } from '../domain/models';

import { resolveRoute } from './route-catalog';
import type { ApplicationContext } from './context';

const forwardedHeaderNames = new Set([
  'accept',
  'authorization',
  'content-type',
  'if-match',
  'if-none-match',
  'idempotency-key',
  'user-agent',
  'x-dev-roles',
  'x-dev-scopes',
  'x-dev-sub',
  'x-dev-tenant-id',
  'x-dev-token-type',
  'x-request-id'
]);

const filterForwardHeaders = (
  headers: Record<string, string>,
  requestId: string,
  principal: GatewayPrincipal | null
): Record<string, string> => {
  const filtered: Record<string, string> = {
    'x-request-id': requestId
  };

  for (const [key, value] of Object.entries(headers)) {
    if (forwardedHeaderNames.has(key.toLowerCase())) {
      filtered[key] = value;
    }
  }

  if (principal) {
    filtered['x-gateway-principal-sub'] = principal.sub;
    filtered['x-gateway-tenant-id'] = principal.tenantId;
    filtered['x-gateway-token-type'] = principal.tokenType;
  }

  return filtered;
};

const buildBody = (
  headers: Record<string, string>,
  body: ProxyRequestInput['body']
): string | Buffer | undefined => {
  if (body === undefined) {
    return undefined;
  }

  if (Buffer.isBuffer(body) || typeof body === 'string') {
    return body;
  }

  const contentType = headers['content-type'] ?? headers['Content-Type'] ?? '';

  if (contentType.includes('application/x-www-form-urlencoded') && typeof body === 'object') {
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
      if (value !== undefined && value !== null) {
        params.set(key, String(value));
      }
    }

    return params.toString();
  }

  return JSON.stringify(body);
};

const filterResponseHeaders = (headers: Record<string, string>): Record<string, string> => {
  const filtered: Record<string, string> = {};

  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();

    if (!['connection', 'content-length', 'keep-alive', 'transfer-encoding'].includes(lower)) {
      filtered[key] = value;
    }
  }

  return filtered;
};

export class ProxyRequestUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: ProxyRequestInput): Promise<{
    routePath: string;
    service: HttpResponsePayload & { service: NonNullable<ReturnType<typeof resolveRoute>>['service']; upstreamUrl: string };
  }> {
    const parsedUrl = new URL(input.url, this.context.config.publicBaseUrl);
    const route = resolveRoute(parsedUrl.pathname);

    if (!route) {
      throw notFound('No upstream route is configured for this path.');
    }

    if (route.authRequired && !input.principal) {
      throw badRequest('Authentication is required for this route.', 'missing_principal');
    }

    const upstreamBaseUrl = this.context.config.upstreams[route.service];
    const upstreamUrl = `${upstreamBaseUrl}${parsedUrl.pathname}${parsedUrl.search}`;
    const response = await this.context.httpClient.request({
      body: buildBody(input.headers, input.body),
      headers: filterForwardHeaders(input.headers, input.requestId, input.principal),
      method: input.method,
      url: upstreamUrl
    });

    await this.context.repositories.gatewayAudit.append({
      durationMs: response.durationMs,
      method: input.method,
      principalSub: input.principal?.sub ?? null,
      requestId: input.requestId,
      responseHeaders: filterResponseHeaders(response.headers),
      routePath: parsedUrl.pathname,
      statusCode: response.statusCode,
      tenantId: input.principal?.tenantId ?? null,
      upstreamService: route.service,
      upstreamUrl
    });

    this.context.metrics.proxyCounter.inc({
      service: route.service,
      status_code: response.statusCode.toString()
    });

    return {
      routePath: parsedUrl.pathname,
      service: {
        ...response,
        headers: filterResponseHeaders(response.headers),
        service: route.service,
        upstreamUrl
      }
    };
  }
}
