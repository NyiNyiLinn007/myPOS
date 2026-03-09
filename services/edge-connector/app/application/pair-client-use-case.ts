import { badRequest, unauthorized } from '../domain/errors';
import type { EdgeClientRecord } from '../domain/models';

import type { ApplicationContext } from './context';

export const defaultEdgeScopes = [
  'devices:read',
  'printer:write',
  'cash_drawer:write',
  'scale:read',
  'terminal:write',
  'scanner:write',
  'audit:read'
] as const;

export interface PairClientInput {
  clientName: string;
  pairingCode: string;
  allowedOrigins?: string[] | undefined;
  scopes?: string[] | undefined;
}

export interface PairClientResult {
  client: EdgeClientRecord;
  clientToken: string;
  websocketBaseUrl: string;
}

const normalizeList = (values: string[] | undefined, fallback: string[]): string[] => {
  const normalized = (values ?? fallback).map((value) => value.trim()).filter(Boolean);
  return [...new Set(normalized)];
};

const toWebSocketBaseUrl = (publicBaseUrl: string): string => {
  const url = new URL(publicBaseUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/rpc/v1';
  url.search = '';
  return url.toString();
};

export class PairClientUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: PairClientInput): Promise<PairClientResult> {
    if (!this.context.tokenService.verifyPairingCode(input.pairingCode)) {
      throw unauthorized('The local pairing code is invalid.');
    }

    const clientName = input.clientName.trim();

    if (clientName.length < 3) {
      throw badRequest('Client name must be at least 3 characters long.', 'invalid_client_name');
    }

    const allowedOrigins = normalizeList(input.allowedOrigins, this.context.config.corsOrigins);
    const scopes = normalizeList(input.scopes, [...defaultEdgeScopes]);
    const issued = this.context.tokenService.issueToken('edge_client');

    const client = await this.context.database.withTransaction(async (databaseClient) => {
      const stored = await this.context.repositories.edgeConnector.upsertClient(
        {
          allowedOrigins,
          clientName,
          scopes,
          tokenHash: issued.tokenHash,
          workstationId: this.context.config.workstationId
        },
        databaseClient
      );

      await this.context.repositories.commandAudit.append(
        {
          clientId: stored.id,
          commandName: 'client.paired',
          deviceId: this.context.config.workstationId,
          deviceType: 'system',
          errorCode: null,
          requestPayload: {
            allowedOrigins,
            clientName,
            scopes
          },
          responsePayload: {
            clientId: stored.id
          },
          sessionId: null,
          status: 'success'
        },
        databaseClient
      );

      return stored;
    });

    return {
      client,
      clientToken: issued.plainText,
      websocketBaseUrl: toWebSocketBaseUrl(this.context.config.publicBaseUrl)
    };
  }
}
