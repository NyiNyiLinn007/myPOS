import Fastify from 'fastify';

export interface CallbackServer {
  received: Array<{ body: string; headers: Record<string, string | string[] | undefined> }>;
  url: string;
  stop: () => Promise<void>;
}

export const startCallbackServer = async (): Promise<CallbackServer> => {
  const app = Fastify({ logger: false });
  const received: Array<{ body: string; headers: Record<string, string | string[] | undefined> }> = [];

  app.post('/webhooks/payments', async (request, reply) => {
    received.push({
      body: typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? {}),
      headers: request.headers as Record<string, string | string[] | undefined>
    });
    reply.status(202);
    return { accepted: true };
  });

  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Callback server address could not be resolved.');
  }

  return {
    received,
    stop: async () => {
      await app.close();
    },
    url: `http://127.0.0.1:${address.port}/webhooks/payments`
  };
};
