import { z } from 'zod';

import { DomainError } from '../app/domain/errors';

export type JsonRpcId = string | number | null;

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: JsonRpcId;
  method: string;
  params?: Record<string, unknown> | undefined;
}

export interface JsonRpcSuccessResponse<T = unknown> {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result: T;
}

export interface JsonRpcErrorResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  error: {
    code: number;
    message: string;
    data?: Record<string, unknown> | undefined;
  };
}

export interface JsonRpcNotification {
  jsonrpc: '2.0';
  method: string;
  params: Record<string, unknown>;
}

const requestSchema = z
  .object({
    id: z.union([z.string(), z.number(), z.null()]),
    jsonrpc: z.literal('2.0'),
    method: z.string().trim().min(1).max(128),
    params: z.record(z.string(), z.unknown()).optional()
  })
  .strict();

export const parseJsonRpcRequest = (payload: string): JsonRpcRequest => requestSchema.parse(JSON.parse(payload));

export const buildJsonRpcNotification = (
  method: string,
  params: Record<string, unknown>
): JsonRpcNotification => ({
  jsonrpc: '2.0',
  method,
  params
});

export const buildJsonRpcErrorResponse = (
  id: JsonRpcId,
  error: unknown
): JsonRpcErrorResponse => {
  if (error instanceof SyntaxError) {
    return {
      error: {
        code: -32700,
        message: 'Parse error'
      },
      id,
      jsonrpc: '2.0'
    };
  }

  if (error instanceof z.ZodError) {
    return {
      error: {
        code: -32600,
        data: {
          issues: error.issues
        },
        message: 'Invalid Request'
      },
      id,
      jsonrpc: '2.0'
    };
  }

  if (error instanceof DomainError) {
    return {
      error: {
        code: mapDomainErrorToRpcCode(error.code),
        data: {
          domainCode: error.code,
          httpStatus: error.statusCode
        },
        message: error.message
      },
      id,
      jsonrpc: '2.0'
    };
  }

  return {
    error: {
      code: -32603,
      message: 'Internal error'
    },
    id,
    jsonrpc: '2.0'
  };
};

const mapDomainErrorToRpcCode = (code: string): number => {
  switch (code) {
    case 'method_not_found':
      return -32601;
    case 'bad_request':
    case 'validation_error':
    case 'invalid_params':
      return -32602;
    case 'unauthorized':
      return -32001;
    case 'forbidden':
      return -32003;
    case 'conflict':
      return -32009;
    default:
      return -32000;
  }
};
