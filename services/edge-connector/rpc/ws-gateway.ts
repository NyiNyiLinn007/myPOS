import type { IncomingMessage } from 'http';
import type { Socket } from 'net';

import type { FastifyInstance } from 'fastify';
import WebSocket, { WebSocketServer, type RawData } from 'ws';

import type { ApplicationContext } from '../app/application/context';
import { ProcessRpcRequestUseCase } from '../app/application/process-rpc-request-use-case';
import { unauthorized } from '../app/domain/errors';
import { buildJsonRpcErrorResponse, buildJsonRpcNotification, parseJsonRpcRequest } from './protocol';

interface EdgeWebSocket extends WebSocket {
  sessionToken?: string | undefined;
}

export class WsGateway {
  private readonly server = new WebSocketServer({ noServer: true });
  private readonly processRpcRequest: ProcessRpcRequestUseCase;
  private readonly upgradeHandler: (
    request: IncomingMessage,
    socket: Socket,
    head: Buffer
  ) => void;

  public constructor(private readonly context: ApplicationContext) {
    this.processRpcRequest = new ProcessRpcRequestUseCase(context);
    this.upgradeHandler = (request, socket, head) => {
      void this.handleUpgrade(request, socket, head);
    };

    this.server.on('connection', (socket, request) => {
      const edgeSocket = socket as EdgeWebSocket;
      const sessionToken = edgeSocket.sessionToken;

      if (!sessionToken) {
        socket.close(1008, 'Missing session token');
        return;
      }

      socket.on('message', (message) => {
        void this.handleMessage(edgeSocket, sessionToken, message);
      });

      socket.send(
        JSON.stringify(
          buildJsonRpcNotification('session.ready', {
            origin: typeof request.headers.origin === 'string' ? request.headers.origin : null
          })
        )
      );
    });

    this.context.deviceRegistry.scanner.on('scan', (event) => {
      this.context.metrics.scannerEventCounter.inc({
        device_id: event.deviceId,
        symbology: event.symbology
      });

      this.broadcast(
        buildJsonRpcNotification('scanner.scan', {
          deviceId: event.deviceId,
          scannedAt: event.scannedAt.toISOString(),
          symbology: event.symbology,
          value: event.value
        })
      );
    });
  }

  public attach(app: FastifyInstance): void {
    app.server.on('upgrade', this.upgradeHandler);
  }

  public close(app: FastifyInstance): void {
    app.server.off('upgrade', this.upgradeHandler);
    this.server.clients.forEach((client) => client.terminate());
    this.server.close();
  }

  private async handleUpgrade(
    request: IncomingMessage,
    socket: Socket,
    head: Buffer
  ): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');

    if (url.pathname !== '/rpc/v1') {
      return;
    }

    try {
      if (!this.context.config.allowInsecureLocalTransport) {
        throw unauthorized('Secure local transport is required for WebSocket connections.');
      }

      const sessionToken = url.searchParams.get('sessionToken');

      if (!sessionToken) {
        throw unauthorized('A WebSocket session token is required.');
      }

      const session = await this.context.repositories.edgeConnector.getActiveSessionByHash(
        this.context.tokenService.hashToken(sessionToken)
      );

      if (!session) {
        throw unauthorized('The supplied WebSocket session is invalid or expired.');
      }

      const origin = typeof request.headers.origin === 'string' ? request.headers.origin : null;

      if (
        origin &&
        session.client.allowedOrigins.length > 0 &&
        !session.client.allowedOrigins.includes('*') &&
        !session.client.allowedOrigins.includes(origin)
      ) {
        throw unauthorized('The origin is not allowed for this paired client.');
      }

      this.server.handleUpgrade(request, socket, head, (webSocket) => {
        const edgeSocket = webSocket as EdgeWebSocket;
        edgeSocket.sessionToken = sessionToken;
        this.server.emit('connection', edgeSocket, request);
      });
    } catch (error) {
      this.rejectUpgrade(socket, error instanceof Error ? error.message : 'Unauthorized');
    }
  }

  private async handleMessage(
    socket: EdgeWebSocket,
    sessionToken: string,
    payload: RawData
  ): Promise<void> {
    let requestId = null;
    const messageText = typeof payload === 'string' ? payload : payload.toString('utf8');

    try {
      const request = parseJsonRpcRequest(messageText);
      requestId = request.id;
      const response = await this.processRpcRequest.execute({
        request,
        sessionToken
      });

      if (response.id !== null) {
        socket.send(JSON.stringify(response));
      }
    } catch (error) {
      socket.send(JSON.stringify(buildJsonRpcErrorResponse(requestId, error)));
    }
  }

  private broadcast(notification: { jsonrpc: '2.0'; method: string; params: Record<string, unknown> }): void {
    const message = JSON.stringify(notification);

    for (const client of this.server.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  }

  private rejectUpgrade(socket: Socket, detail: string): void {
    socket.write(
      'HTTP/1.1 401 Unauthorized\r\n' +
        'Connection: close\r\n' +
        'Content-Type: text/plain\r\n' +
        `Content-Length: ${Buffer.byteLength(detail)}\r\n` +
        '\r\n' +
        detail
    );
    socket.destroy();
  }
}
