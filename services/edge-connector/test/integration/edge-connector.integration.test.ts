import { createServer } from 'net';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';

import { buildApp, createApplicationContext } from '../../app/app';

import {
  resetDatabase,
  startIntegrationHarness,
  type IntegrationHarness
} from '../helpers/postgres-test-container';

describe('edge connector integration', () => {
  let harness: IntegrationHarness | undefined;
  let skipReason: string | undefined;

  beforeAll(async () => {
    try {
      harness = await startIntegrationHarness();
    } catch (error) {
      skipReason = error instanceof Error ? error.message : 'Container runtime unavailable';
    }
  }, 120_000);

  afterAll(async () => {
    if (harness) {
      await harness.stop();
    }
  });

  beforeEach(async () => {
    if (harness) {
      await resetDatabase(harness.pool);
    }
  });

  it('pairs a client, creates a session, and lists devices over HTTP', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const port = await getAvailablePort();
    const config = {
      ...harness.config,
      port,
      publicBaseUrl: `http://127.0.0.1:${port}`
    };
    const context = createApplicationContext(config);
    const app = await buildApp(context);
    await app.listen({ host: config.host, port: config.port });

    try {
      const pairing = await postJson<{ clientId: string; clientToken: string }>(`http://127.0.0.1:${port}/api/v1/pairings`, {
        clientName: 'cashier-browser',
        pairingCode: config.pairingCode
      });
      const session = await postJson<{ sessionId: string }>(`http://127.0.0.1:${port}/api/v1/sessions`, {
        clientToken: pairing.clientToken
      });
      const devices = await getJson<{ items: unknown[] }>(`http://127.0.0.1:${port}/api/v1/devices`, {
        'x-edge-client-token': pairing.clientToken
      });

      expect(pairing.clientId).toBeTruthy();
      expect(session.sessionId).toBeTruthy();
      expect(devices.items).toHaveLength(5);
    } finally {
      await app.close();
      await context.database.close();
    }
  }, 15_000);

  it('executes device.list and receipt.print over websocket rpc', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const port = await getAvailablePort();
    const config = {
      ...harness.config,
      port,
      publicBaseUrl: `http://127.0.0.1:${port}`
    };
    const context = createApplicationContext(config);
    const app = await buildApp(context);
    await app.listen({ host: config.host, port: config.port });

    try {
      const pairing = await postJson<{ clientToken: string }>(`http://127.0.0.1:${port}/api/v1/pairings`, {
        clientName: 'cashier-browser',
        pairingCode: config.pairingCode
      });
      const session = await postJson<{ websocketUrl: string }>(`http://127.0.0.1:${port}/api/v1/sessions`, {
        clientToken: pairing.clientToken
      });
      const socket = await connectWebSocket(session.websocketUrl);

      try {
        await waitForMessage(socket);

        socket.send(
          JSON.stringify({
            id: 'device-list',
            jsonrpc: '2.0',
            method: 'device.list',
            params: {}
          })
        );
        const deviceListResponse = await waitForMessage(socket);

        socket.send(
          JSON.stringify({
            id: 'print-1',
            jsonrpc: '2.0',
            method: 'receipt.print',
            params: {
              lines: [
                {
                  type: 'text',
                  value: 'Sale Total: 12.00'
                }
              ],
              template: 'thermal'
            }
          })
        );
        const printResponse = await waitForMessage(socket);

        expect(deviceListResponse.result.items).toHaveLength(5);
        expect(printResponse.result.printerId).toBe('printer-main');
      } finally {
        socket.close();
      }
    } finally {
      await app.close();
      await context.database.close();
    }
  }, 15_000);

  it('broadcasts scanner events and exposes them in command audit', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const port = await getAvailablePort();
    const config = {
      ...harness.config,
      port,
      publicBaseUrl: `http://127.0.0.1:${port}`
    };
    const context = createApplicationContext(config);
    const app = await buildApp(context);
    await app.listen({ host: config.host, port: config.port });

    try {
      const pairing = await postJson<{ clientToken: string }>(`http://127.0.0.1:${port}/api/v1/pairings`, {
        clientName: 'cashier-browser',
        pairingCode: config.pairingCode
      });
      const session = await postJson<{ websocketUrl: string }>(`http://127.0.0.1:${port}/api/v1/sessions`, {
        clientToken: pairing.clientToken
      });
      const socket = await connectWebSocket(session.websocketUrl);

      try {
        await waitForMessage(socket);

        socket.send(
          JSON.stringify({
            id: 'scan-1',
            jsonrpc: '2.0',
            method: 'scanner.simulateScan',
            params: {
              symbology: 'ean13',
              value: '1234567890123'
            }
          })
        );

        const first = await waitForMessage(socket);
        const second = await waitForMessage(socket);
        const notification = [first, second].find((item) => item.method === 'scanner.scan');
        const commandAudit = await getJson<{ items: Array<{ commandName: string }> }>(`http://127.0.0.1:${port}/api/v1/command-audit?limit=10`, {
          'x-edge-client-token': pairing.clientToken
        });

        expect(notification?.params.value).toBe('1234567890123');
        expect(commandAudit.items.some((item) => item.commandName === 'scanner.simulateScan')).toBe(true);
      } finally {
        socket.close();
      }
    } finally {
      await app.close();
      await context.database.close();
    }
  }, 15_000);
});

const getAvailablePort = async (): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();

      if (!address || typeof address === 'string') {
        reject(new Error('Unable to reserve a port.'));
        return;
      }

      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(address.port);
      });
    });
  });

const postJson = async <T extends Record<string, unknown>>(
  url: string,
  body: Record<string, unknown>
): Promise<T> => {
  const response = await fetch(url, {
    body: JSON.stringify(body),
    headers: {
      'content-type': 'application/json'
    },
    method: 'POST'
  });

  return response.json() as Promise<T>;
};

const getJson = async <T extends Record<string, unknown>>(
  url: string,
  headers: Record<string, string>
): Promise<T> => {
  const response = await fetch(url, {
    headers
  });

  return response.json() as Promise<T>;
};

const connectWebSocket = async (url: string): Promise<WebSocket> =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.once('open', () => resolve(socket));
    socket.once('error', reject);
  });

const waitForMessage = async (socket: WebSocket): Promise<Record<string, any>> =>
  new Promise((resolve, reject) => {
    socket.once('message', (data) => {
      try {
        resolve(JSON.parse(data.toString('utf8')) as Record<string, any>);
      } catch (error) {
        reject(error);
      }
    });
    socket.once('error', reject);
  });
