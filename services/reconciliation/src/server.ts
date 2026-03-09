import 'dotenv/config';

import { buildApp, createApplicationContext } from './app';
import { loadConfig } from './config/env';

const start = async (): Promise<void> => {
  const config = loadConfig();
  const context = createApplicationContext(config);
  const app = await buildApp(context);

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down reconciliation service');
    await app.close();
    await context.database.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await app.listen({
      host: config.host,
      port: config.port
    });
  } catch (error) {
    app.log.error({ err: error }, 'Failed to start reconciliation service');
    await context.database.close();
    process.exit(1);
  }
};

void start();
