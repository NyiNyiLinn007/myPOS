import { z, ZodError } from 'zod';

import { badRequest, forbidden, methodNotFound, notFound, unauthorized } from '../domain/errors';
import type { EdgeSessionContext } from '../domain/models';
import type { JsonRpcRequest, JsonRpcSuccessResponse } from '../../rpc/protocol';

import type { ApplicationContext } from './context';

const receiptLineSchema = z.discriminatedUnion('type', [
  z.object({
    align: z.enum(['left', 'center', 'right']).optional(),
    emphasized: z.boolean().optional(),
    type: z.literal('text'),
    value: z.string().trim().min(1).max(256)
  }),
  z.object({
    type: z.literal('separator'),
    value: z.string().trim().max(256).optional()
  }),
  z.object({
    type: z.literal('qr'),
    value: z.string().trim().min(1).max(512)
  })
]);

const receiptPrintSchema = z
  .object({
    cutPaper: z.boolean().optional(),
    lines: z.array(receiptLineSchema).min(1),
    openDrawer: z.boolean().optional(),
    printerId: z.string().trim().min(1).max(128).optional(),
    template: z.enum(['thermal', 'full']).default('thermal')
  })
  .strict();

const cashDrawerKickSchema = z
  .object({
    drawerId: z.string().trim().min(1).max(128).optional()
  })
  .strict();

const terminalAuthorizeSchema = z
  .object({
    amountMinor: z.number().int().positive(),
    captureMode: z.enum(['automatic', 'manual']).default('manual'),
    currencyCode: z.string().trim().min(3).max(3),
    orderId: z.string().trim().min(1).max(128),
    terminalId: z.string().trim().min(1).max(128).optional()
  })
  .strict();

const terminalCaptureSchema = z
  .object({
    amountMinor: z.number().int().positive(),
    providerReference: z.string().trim().min(1).max(255),
    terminalId: z.string().trim().min(1).max(128).optional()
  })
  .strict();

const scannerSimulateSchema = z
  .object({
    symbology: z.enum(['ean13', 'code128', 'qr', 'manual']).default('manual'),
    value: z.string().trim().min(1).max(255)
  })
  .strict();

const parseParams = <T>(schema: z.ZodSchema<T>, params: Record<string, unknown>): T => {
  try {
    return schema.parse(params);
  } catch (error) {
    if (error instanceof ZodError) {
      throw badRequest(error.issues.map((issue) => issue.message).join('; '), 'invalid_params');
    }

    throw error;
  }
};

const scopeByMethod: Record<string, string> = {
  'cashDrawer.kick': 'cash_drawer:write',
  'device.list': 'devices:read',
  'receipt.print': 'printer:write',
  'scale.readWeight': 'scale:read',
  'scanner.simulateScan': 'scanner:write',
  'terminal.authorize': 'terminal:write',
  'terminal.capture': 'terminal:write'
};

export interface ProcessRpcRequestInput {
  sessionToken: string;
  request: JsonRpcRequest;
}

export class ProcessRpcRequestUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(
    input: ProcessRpcRequestInput
  ): Promise<JsonRpcSuccessResponse<Record<string, unknown>>> {
    const sessionContext = await this.authenticateSession(input.sessionToken);
    const requestPayload = input.request.params ?? {};

    try {
      const result = await this.dispatch(sessionContext, input.request.method, requestPayload);

      await this.context.database.withTransaction(async (databaseClient) => {
        const usedAt = new Date();
        await this.context.repositories.edgeConnector.touchSessionLastUsed(
          sessionContext.session.id,
          usedAt,
          databaseClient
        );
        await this.context.repositories.edgeConnector.touchClientLastUsed(
          sessionContext.client.id,
          usedAt,
          databaseClient
        );
        await this.context.repositories.commandAudit.append(
          {
            clientId: sessionContext.client.id,
            commandName: input.request.method,
            deviceId: resolveAuditDeviceId(input.request.method),
            deviceType: resolveAuditDeviceType(input.request.method),
            errorCode: null,
            requestPayload,
            responsePayload: result,
            sessionId: sessionContext.session.id,
            status: 'success'
          },
          databaseClient
        );
      });

      this.context.metrics.rpcCounter.inc({
        method: input.request.method,
        outcome: 'success'
      });

      return {
        id: input.request.id,
        jsonrpc: '2.0',
        result
      };
    } catch (error) {
      await this.context.repositories.commandAudit.append({
        clientId: sessionContext.client.id,
        commandName: input.request.method,
        deviceId: resolveAuditDeviceId(input.request.method),
        deviceType: resolveAuditDeviceType(input.request.method),
        errorCode: error instanceof Error && 'code' in error ? String((error as { code: unknown }).code) : null,
        requestPayload,
        responsePayload: null,
        sessionId: sessionContext.session.id,
        status: error instanceof Error && error.name === 'DomainError' ? 'rejected' : 'failed'
      });

      this.context.metrics.rpcCounter.inc({
        method: input.request.method,
        outcome:
          error instanceof Error && 'code' in error
            ? String((error as { code: unknown }).code)
            : 'failed'
      });

      throw error;
    }
  }

  private async authenticateSession(sessionToken: string): Promise<EdgeSessionContext> {
    const session = await this.context.repositories.edgeConnector.getActiveSessionByHash(
      this.context.tokenService.hashToken(sessionToken)
    );

    if (!session) {
      throw unauthorized('The supplied WebSocket session is invalid or expired.');
    }

    return session;
  }

  private assertScope(session: EdgeSessionContext, method: string): void {
    const requiredScope = scopeByMethod[method];

    if (!requiredScope) {
      throw methodNotFound();
    }

    if (!session.client.scopes.includes(requiredScope)) {
      throw forbidden('The paired client is missing the required device scope.');
    }
  }

  private async dispatch(
    session: EdgeSessionContext,
    method: string,
    params: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    this.assertScope(session, method);

    switch (method) {
      case 'device.list':
        return {
          items: this.context.deviceRegistry.listDevices()
        };
      case 'receipt.print': {
        const parsed = parseParams(receiptPrintSchema, params);
        const printerId = parsed.printerId ?? this.context.deviceRegistry.printer.descriptor.id;

        if (printerId !== this.context.deviceRegistry.printer.descriptor.id) {
          throw notFound('Requested printer was not found.');
        }

        const printed = await this.context.deviceRegistry.printer.printReceipt({
          cutPaper: parsed.cutPaper,
          lines: parsed.lines,
          openDrawer: parsed.openDrawer,
          printerId,
          template: parsed.template ?? 'thermal'
        });

        if (parsed.openDrawer) {
          await this.context.deviceRegistry.cashDrawer.kick();
        }

        return {
          bytesWritten: printed.bytesWritten,
          preview: printed.preview,
          printedAt: printed.printedAt.toISOString(),
          printerId: printed.printerId
        };
      }
      case 'cashDrawer.kick': {
        const parsed = parseParams(cashDrawerKickSchema, params);
        const drawerId = parsed.drawerId ?? this.context.deviceRegistry.cashDrawer.descriptor.id;

        if (drawerId !== this.context.deviceRegistry.cashDrawer.descriptor.id) {
          throw notFound('Requested cash drawer was not found.');
        }

        const kicked = await this.context.deviceRegistry.cashDrawer.kick();

        return {
          drawerId: kicked.drawerId,
          kickedAt: kicked.kickedAt.toISOString()
        };
      }
      case 'scale.readWeight': {
        const reading = await this.context.deviceRegistry.scale.readWeight();
        return {
          measuredAt: reading.measuredAt.toISOString(),
          scaleId: reading.scaleId,
          stable: reading.stable,
          unit: reading.unit,
          weight: reading.weight
        };
      }
      case 'terminal.authorize': {
        const parsed = parseParams(terminalAuthorizeSchema, params);
        const terminalId = parsed.terminalId ?? this.context.deviceRegistry.terminal.descriptor.id;

        if (terminalId !== this.context.deviceRegistry.terminal.descriptor.id) {
          throw notFound('Requested terminal was not found.');
        }

        const result = await this.context.deviceRegistry.terminal.authorize({
          amountMinor: parsed.amountMinor,
          captureMode: parsed.captureMode ?? 'manual',
          currencyCode: parsed.currencyCode.toUpperCase(),
          orderId: parsed.orderId,
          terminalId
        });

        return {
          authorizedMinor: result.authorizedMinor,
          capturedMinor: result.capturedMinor,
          cardToken: result.cardToken,
          providerReference: result.providerReference,
          status: result.status,
          terminalId: result.terminalId
        };
      }
      case 'terminal.capture': {
        const parsed = parseParams(terminalCaptureSchema, params);
        const terminalId = parsed.terminalId ?? this.context.deviceRegistry.terminal.descriptor.id;

        if (terminalId !== this.context.deviceRegistry.terminal.descriptor.id) {
          throw notFound('Requested terminal was not found.');
        }

        const result = await this.context.deviceRegistry.terminal.capture({
          amountMinor: parsed.amountMinor,
          providerReference: parsed.providerReference,
          terminalId
        });

        return {
          capturedMinor: result.capturedMinor,
          providerReference: result.providerReference,
          status: result.status,
          terminalId: result.terminalId
        };
      }
      case 'scanner.simulateScan': {
        const parsed = parseParams(scannerSimulateSchema, params);
        const event = await this.context.deviceRegistry.scanner.simulateScan({
          symbology: parsed.symbology ?? 'manual',
          value: parsed.value
        });
        return {
          deviceId: event.deviceId,
          scannedAt: event.scannedAt.toISOString(),
          symbology: event.symbology,
          value: event.value
        };
      }
      default:
        throw methodNotFound();
    }
  }
}

const resolveAuditDeviceType = (
  method: string
): 'system' | 'printer' | 'cash_drawer' | 'scale' | 'terminal' | 'scanner' => {
  switch (method) {
    case 'receipt.print':
      return 'printer';
    case 'cashDrawer.kick':
      return 'cash_drawer';
    case 'scale.readWeight':
      return 'scale';
    case 'terminal.authorize':
    case 'terminal.capture':
      return 'terminal';
    case 'scanner.simulateScan':
      return 'scanner';
    default:
      return 'system';
  }
};

const resolveAuditDeviceId = (method: string): string => {
  switch (method) {
    case 'receipt.print':
      return 'printer-main';
    case 'cashDrawer.kick':
      return 'drawer-main';
    case 'scale.readWeight':
      return 'scale-main';
    case 'terminal.authorize':
    case 'terminal.capture':
      return 'terminal-main';
    case 'scanner.simulateScan':
      return 'scanner-main';
    default:
      return 'edge-control-plane';
  }
};
