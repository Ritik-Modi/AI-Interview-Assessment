// Entry point: `pnpm executor:dev` (tsx) or `node executor/dist/server.mjs` (built).
import { pistonBackend } from './backend';
import { loadConfig } from './config';
import { bullQueue, memoryQueue } from './queue';
import { createServer } from './server';

async function main() {
  const config = loadConfig();
  const backend = pistonBackend(config.pistonUrl);
  const queue = config.redisUrl
    ? await bullQueue(backend, { ...config, redisUrl: config.redisUrl })
    : memoryQueue(backend, config);
  const server = createServer({ secret: config.secret, queue });

  server.listen(config.port, config.host, () => {
    console.log(
      `[executor] listening on ${config.host}:${config.port} (${config.redisUrl ? 'redis' : 'memory'} queue, concurrency ${config.concurrency})`,
    );
  });

  const stop = async () => {
    server.close();
    await queue.close();
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch((err) => {
  console.error('[executor] failed to start:', err instanceof Error ? err.message : err);
  process.exit(1);
});
