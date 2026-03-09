import { describe, expect, it } from 'vitest';

import { badRequest, forbidden, methodNotFound, unauthorized } from '../../app/domain/errors';
import {
  buildJsonRpcErrorResponse,
  buildJsonRpcNotification,
  parseJsonRpcRequest
} from '../../rpc/protocol';

describe('rpc protocol helpers', () => {
  it('parses valid JSON-RPC requests', () => {
    expect(
      parseJsonRpcRequest(
        JSON.stringify({
          id: '1',
          jsonrpc: '2.0',
          method: 'device.list',
          params: {}
        })
      )
    ).toMatchObject({
      id: '1',
      method: 'device.list'
    });
  });

  it('maps domain and parser errors to JSON-RPC error objects', () => {
    expect(buildJsonRpcErrorResponse('1', methodNotFound()).error.code).toBe(-32601);
    expect(buildJsonRpcErrorResponse('1', badRequest('bad')).error.code).toBe(-32602);
    expect(buildJsonRpcErrorResponse('1', unauthorized()).error.code).toBe(-32001);
    expect(buildJsonRpcErrorResponse('1', forbidden()).error.code).toBe(-32003);
    expect(buildJsonRpcErrorResponse(null, new SyntaxError('bad')).error.code).toBe(-32700);
    expect(buildJsonRpcErrorResponse(null, new Error('boom')).error.code).toBe(-32603);
  });

  it('builds scanner notifications', () => {
    expect(
      buildJsonRpcNotification('scanner.scan', {
        value: '123'
      })
    ).toMatchObject({
      method: 'scanner.scan'
    });
  });
});
