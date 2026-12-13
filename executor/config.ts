// Executor service settings, all from env. See infra/executor/README.md.

export type ExecutorConfig = {
  secret: string;
  pistonUrl: string;
  /** Unset → in-memory queue (dev, tests). Set → BullMQ on this Redis. */
  redisUrl: string | undefined;
  host: string;
  port: number;
  /** How many submissions run at the same time. */
  concurrency: number;
  /** Submissions allowed to wait. More than this gets 429. */
  maxPending: number;
};

function int(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a positive integer`);
  return n;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ExecutorConfig {
  const secret = env.EXECUTOR_SECRET?.trim() ?? '';
  if (secret.length < 32) throw new Error('EXECUTOR_SECRET must be set to at least 32 characters');
  const pistonUrl = env.PISTON_URL?.trim().replace(/\/+$/, '') ?? '';
  if (!pistonUrl) throw new Error('PISTON_URL must point at the local Piston API');
  return {
    secret,
    pistonUrl,
    redisUrl: env.REDIS_URL?.trim() || undefined,
    // Loopback by default: Caddy (or a tunnel) is the only thing facing the network.
    host: env.EXECUTOR_HOST?.trim() || '127.0.0.1',
    port: int(env.EXECUTOR_PORT, 8080, 'EXECUTOR_PORT'),
    concurrency: int(env.EXECUTOR_CONCURRENCY, 4, 'EXECUTOR_CONCURRENCY'),
    maxPending: int(env.EXECUTOR_MAX_PENDING, 200, 'EXECUTOR_MAX_PENDING'),
  };
}
