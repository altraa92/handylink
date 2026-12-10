import { buildApp } from './app.js';
import { env } from './config/env.js';
import { closeDb } from './db/index.js';

async function main(): Promise<void> {
  const app = await buildApp({ logger: true });
  const shutdown = async (): Promise<void> => {
    await app.close();
    await closeDb();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
