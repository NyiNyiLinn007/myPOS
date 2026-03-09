import type { PoolClient } from 'pg';

import type { ApplicationContext } from '../../src/application/context';
import { routeCatalog } from '../../src/application/route-catalog';
import type {
  GatewayAuditInput,
  GatewayAuditRecord,
  GatewayPrincipal,
  HttpResponsePayload
} from '../../src/domain/models';
import { AuditChecksumService } from '../../src/infra/audit-checksum-service';
import { GatewayMetrics } from '../../src/infra/metrics';
import type { HttpClient, HttpRequestInput } from '../../src/infra/http-client';
import type { TokenVerifier } from '../../src/infra/token-verifier';
import type { GatewayAuditRepository } from '../../src/infra/repositories/contracts';

import { createTestConfig } from './base-config';

export class FakeDatabase {
  public async query(): Promise<never> {
    throw new Error('query() is not implemented in unit tests');
  }

  public async withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    return work({} as PoolClient);
  }

  public async close(): Promise<void> {
    return Promise.resolve();
  }
}

export class FakeHttpClient implements HttpClient {
  public readonly calls: HttpRequestInput[] = [];
  public handler: (input: HttpRequestInput) => Promise<HttpResponsePayload> = async () => ({
    body: Buffer.from('{}'),
    durationMs: 8,
    headers: {
      'content-type': 'application/json'
    },
    statusCode: 200
  });

  public async request(input: HttpRequestInput): Promise<HttpResponsePayload> {
    this.calls.push({
      ...input,
      body: Buffer.isBuffer(input.body) ? Buffer.from(input.body) : input.body
    });

    return this.handler(input);
  }
}

export class InMemoryGatewayAuditRepository implements GatewayAuditRepository {
  public readonly items: GatewayAuditRecord[] = [];
  private readonly checksumService = new AuditChecksumService();

  public async append(input: GatewayAuditInput): Promise<GatewayAuditRecord> {
    const occurredAt = new Date();
    const previousChecksum = this.items.at(-1)?.checksum ?? null;
    const record: GatewayAuditRecord = {
      checksum: this.checksumService.compute(input, previousChecksum, occurredAt),
      eventId: `audit-${this.items.length + 1}`,
      occurredAt,
      previousChecksum,
      ...structuredClone(input)
    };

    this.items.push(record);
    return structuredClone(record);
  }

  public async listRecent(limit: number): Promise<GatewayAuditRecord[]> {
    return this.items.slice(-limit).reverse().map((item) => structuredClone(item));
  }
}

export class StubTokenVerifier {
  public readonly authorizationHeaders: string[] = [];
  public readonly devHeaderCalls: Array<Record<string, unknown>> = [];

  public authorizationPrincipal: GatewayPrincipal = {
    roles: ['tenant_admin'],
    scopes: ['gateway:read'],
    sub: 'auth-user',
    tenantId: '11111111-1111-1111-1111-111111111111',
    tokenType: 'user'
  };

  public devPrincipal: GatewayPrincipal = {
    roles: ['tenant_admin'],
    scopes: ['gateway:read'],
    sub: 'dev-user',
    tenantId: '11111111-1111-1111-1111-111111111111',
    tokenType: 'user'
  };

  public authorizationError: Error | null = null;
  public devError: Error | null = null;

  public verifyAuthorizationHeader(authorizationHeader: string | undefined): GatewayPrincipal {
    this.authorizationHeaders.push(authorizationHeader ?? '');

    if (this.authorizationError) {
      throw this.authorizationError;
    }

    return structuredClone(this.authorizationPrincipal);
  }

  public fromDevHeaders(headers: Record<string, unknown>): GatewayPrincipal {
    this.devHeaderCalls.push(structuredClone(headers));

    if (this.devError) {
      throw this.devError;
    }

    return structuredClone(this.devPrincipal);
  }
}

export interface GatewayUnitTestContext {
  context: ApplicationContext;
  database: FakeDatabase;
  gatewayAudit: InMemoryGatewayAuditRepository;
  httpClient: FakeHttpClient;
  tokenVerifier: StubTokenVerifier;
}

export const createUnitTestContext = (): GatewayUnitTestContext => {
  const database = new FakeDatabase();
  const gatewayAudit = new InMemoryGatewayAuditRepository();
  const httpClient = new FakeHttpClient();
  const tokenVerifier = new StubTokenVerifier();

  return {
    context: {
      config: createTestConfig(),
      database: database as unknown as ApplicationContext['database'],
      httpClient,
      metrics: new GatewayMetrics(),
      repositories: {
        gatewayAudit
      },
      routeCatalog,
      tokenVerifier: tokenVerifier as unknown as TokenVerifier
    },
    database,
    gatewayAudit,
    httpClient,
    tokenVerifier
  };
};
