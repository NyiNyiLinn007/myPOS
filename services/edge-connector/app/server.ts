import 'dotenv/config';

import { buildApp, createApplicationContext } from './app';
import { loadConfig } from './config/env';

const start = async (): Promise<void> => {
  const config = loadConfig();
  const context = createApplicationContext(config);
  const app = await buildApp(context);

  try {
    await app.listen({
      host: config.host,
      port: config.port
    });

    app.log.info({ port: config.port }, 'Edge connector listening');
  } catch (error) {
    app.log.error({ err: error }, 'Unable to start edge connector');
    await context.database.close();
    process.exitCode = 1;
  }
};

void start();
