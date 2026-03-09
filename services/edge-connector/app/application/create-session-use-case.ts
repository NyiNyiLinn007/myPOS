import { unauthorized } from '../domain/errors';
import type { EdgeSessionRecord } from '../domain/models';

import type { ApplicationContext } from './context';

export interface CreateSessionInput {
  clientToken: string;
}

export interface CreateSessionResult {
  clientId: string;
  session: EdgeSessionRecord;
  sessionToken: string;
  websocketUrl: string;
}

const toWebSocketUrl = (publicBaseUrl: string, sessionToken: string): string => {
  const url = new URL(publicBaseUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/rpc/v1';
  url.searchParams.set('sessionToken', sessionToken);
  return url.toString();
};

export class CreateSessionUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: CreateSessionInput): Promise<CreateSessionResult> {
    const tokenHash = this.context.tokenService.hashToken(input.clientToken);
    const client = await this.context.repositories.edgeConnector.getClientByTokenHash(tokenHash);

    if (!client) {
      throw unauthorized('The supplied edge client token is invalid.');
    }

    const issued = this.context.tokenService.issueToken('edge_session');
    const expiresAt = new Date(Date.now() + this.context.config.sessionTtlMinutes * 60_000);

    const session = await this.context.database.withTransaction(async (databaseClient) => {
      const stored = await this.context.repositories.edgeConnector.createSession(
        {
          clientId: client.id,
          expiresAt,
          sessionHash: issued.tokenHash
        },
        databaseClient
      );

      await this.context.repositories.edgeConnector.touchClientLastUsed(
        client.id,
        new Date(),
        databaseClient
      );
      await this.context.repositories.commandAudit.append(
        {
          clientId: client.id,
          commandName: 'session.created',
          deviceId: this.context.config.workstationId,
          deviceType: 'system',
          errorCode: null,
          requestPayload: {},
          responsePayload: {
            expiresAt: expiresAt.toISOString(),
            sessionId: stored.id
          },
          sessionId: stored.id,
          status: 'success'
        },
        databaseClient
      );

      return stored;
    });

    return {
      clientId: client.id,
      session,
      sessionToken: issued.plainText,
      websocketUrl: toWebSocketUrl(this.context.config.publicBaseUrl, issued.plainText)
    };
  }
}
