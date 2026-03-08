import Fastify from 'fastify';

import { buildWebhookSignatureHeader } from '../../src/infra/providers/webhook-signing';

export interface SimulatorStubServer {
  baseUrl: string;
  stop: () => Promise<void>;
  signWebhook: (payload: Record<string, unknown>) => { body: string; signature: string };
}

interface SimulatedPayment {
  authorizedMinor: number;
  capturedMinor: number;
  refundedMinor: number;
  status: 'authorized' | 'captured' | 'refunded' | 'voided' | 'failed';
}

export const startSimulatorStubServer = async (
  apiKey = 'sim-api-key',
  webhookSecret = 'simulator-secret'
): Promise<SimulatorStubServer> => {
  const app = Fastify({ logger: false });
  const payments = new Map<string, SimulatedPayment>();
  let sequence = 1;

  const requireApiKey = (headers: Record<string, unknown>) => {
    if (apiKey && headers['x-api-key'] !== apiKey) {
      return false;
    }

    return true;
  };

  app.post('/api/v1/payments/authorize', async (request, reply) => {
    if (!requireApiKey(request.headers as Record<string, unknown>)) {
      reply.status(401);
      return { error: 'unauthorized' };
    }

    const payload = request.body as {
      amountMinor: number;
      captureMode: 'manual' | 'automatic';
      paymentToken: string;
    };

    if (payload.paymentToken.includes('fail')) {
      return {
        authorizedMinor: 0,
        capturedMinor: 0,
        failureCode: 'card_declined',
        failureMessage: 'Simulated decline',
        providerOperationId: `simop_${sequence++}`,
        providerPaymentId: `simpay_${sequence++}`,
        status: 'failed'
      };
    }

    const providerPaymentId = `simpay_${sequence++}`;
    const status = payload.captureMode === 'automatic' ? 'captured' : 'authorized';
    const record: SimulatedPayment = {
      authorizedMinor: payload.amountMinor,
      capturedMinor: status === 'captured' ? payload.amountMinor : 0,
      refundedMinor: 0,
      status
    };

    payments.set(providerPaymentId, record);

    return {
      authorizedMinor: record.authorizedMinor,
      capturedMinor: record.capturedMinor,
      providerOperationId: `simop_${sequence++}`,
      providerPaymentId,
      status
    };
  });

  app.post('/api/v1/payments/:providerPaymentId/capture', async (request, reply) => {
    if (!requireApiKey(request.headers as Record<string, unknown>)) {
      reply.status(401);
      return { error: 'unauthorized' };
    }

    const params = request.params as { providerPaymentId: string };
    const payload = request.body as { amountMinor: number };
    const record = payments.get(params.providerPaymentId);

    if (!record) {
      reply.status(404);
      return { error: 'not_found' };
    }

    record.capturedMinor += payload.amountMinor;
    record.status = record.capturedMinor >= record.authorizedMinor ? 'captured' : 'authorized';

    return {
      authorizedMinor: record.authorizedMinor,
      capturedMinor: payload.amountMinor,
      providerOperationId: `simop_${sequence++}`,
      providerPaymentId: params.providerPaymentId,
      status: 'captured'
    };
  });

  app.post('/api/v1/payments/:providerPaymentId/refunds', async (request, reply) => {
    if (!requireApiKey(request.headers as Record<string, unknown>)) {
      reply.status(401);
      return { error: 'unauthorized' };
    }

    const params = request.params as { providerPaymentId: string };
    const payload = request.body as { amountMinor: number };
    const record = payments.get(params.providerPaymentId);

    if (!record) {
      reply.status(404);
      return { error: 'not_found' };
    }

    record.refundedMinor += payload.amountMinor;
    record.status = record.refundedMinor >= record.capturedMinor ? 'refunded' : 'captured';

    return {
      providerOperationId: `simop_${sequence++}`,
      providerPaymentId: params.providerPaymentId,
      refundedMinor: payload.amountMinor,
      status: 'refunded'
    };
  });

  app.post('/api/v1/payments/:providerPaymentId/void', async (request, reply) => {
    if (!requireApiKey(request.headers as Record<string, unknown>)) {
      reply.status(401);
      return { error: 'unauthorized' };
    }

    const params = request.params as { providerPaymentId: string };
    const record = payments.get(params.providerPaymentId);

    if (!record) {
      reply.status(404);
      return { error: 'not_found' };
    }

    record.status = 'voided';

    return {
      providerOperationId: `simop_${sequence++}`,
      providerPaymentId: params.providerPaymentId,
      status: 'voided'
    };
  });

  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Simulator stub address could not be resolved.');
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    signWebhook: (payload) => {
      const body = JSON.stringify(payload);
      return {
        body,
        signature: buildWebhookSignatureHeader(webhookSecret, body)
      };
    },
    stop: async () => {
      await app.close();
    }
  };
};
