// =====================================================================
// queue.ts — submission queue with a concurrency limit.
//
// Two implementations behind one interface:
//   memoryQueue  FIFO in this process. Dev and tests; also fine for one box.
//   bullQueue    BullMQ on local Redis. Survives a service restart (queued
//                jobs are kept) and is the production default.
// Both: first in, first out; a full queue rejects instead of dropping work.
// =====================================================================

import { Queue, QueueEvents, Worker } from 'bullmq';
import IORedis from 'ioredis';
import type { RunResult } from '../lib/executor/judge';
import type { ExecuteRequest } from '../lib/executor/protocol';
import type { Backend } from './backend';

export class QueueFullError extends Error {}
export class QueueTimeoutError extends Error {}

export type SubmissionQueue = {
  submit(req: ExecuteRequest): Promise<RunResult[]>;
  /** Waiting plus running. */
  depth(): Promise<number>;
  close(): Promise<void>;
};

/** How long a caller waits for its result, queue time included. */
const WAIT_TIMEOUT_MS = 55_000;

export function memoryQueue(
  backend: Backend,
  opts: { concurrency: number; maxPending: number },
): SubmissionQueue {
  type Item = {
    req: ExecuteRequest;
    resolve: (r: RunResult[]) => void;
    reject: (e: unknown) => void;
  };
  const waiting: Item[] = [];
  let running = 0;

  const pump = () => {
    while (running < opts.concurrency && waiting.length > 0) {
      const item = waiting.shift()!;
      running++;
      backend(item.req)
        .then(item.resolve, item.reject)
        .finally(() => {
          running--;
          pump();
        });
    }
  };

  return {
    submit(req) {
      if (waiting.length >= opts.maxPending) return Promise.reject(new QueueFullError());
      return new Promise((resolve, reject) => {
        waiting.push({ req, resolve, reject });
        pump();
      });
    },
    depth: async () => waiting.length + running,
    close: async () => {},
  };
}

export async function bullQueue(
  backend: Backend,
  opts: { redisUrl: string; concurrency: number; maxPending: number; name?: string },
): Promise<SubmissionQueue> {
  const name = opts.name ?? 'executions';
  // BullMQ needs maxRetriesPerRequest: null on its connections.
  const connect = () => new IORedis(opts.redisUrl, { maxRetriesPerRequest: null });
  const queueConn = connect();
  const eventsConn = connect();
  const workerConn = connect();

  const queue = new Queue<ExecuteRequest, RunResult[]>(name, { connection: queueConn });
  const events = new QueueEvents(name, { connection: eventsConn });
  const worker = new Worker<ExecuteRequest, RunResult[]>(name, (job) => backend(job.data), {
    connection: workerConn,
    concurrency: opts.concurrency,
  });
  worker.on('error', (err) => console.error('[executor] worker error:', err.message));
  await events.waitUntilReady();

  return {
    async submit(req) {
      if ((await queue.getWaitingCount()) >= opts.maxPending) throw new QueueFullError();
      // User code sits in Redis only until the job is done. Keep failures a few minutes for debugging.
      const job = await queue.add('run', req, {
        attempts: 1,
        removeOnComplete: { age: 30 },
        removeOnFail: { age: 300 },
      });
      try {
        return (await job.waitUntilFinished(events, WAIT_TIMEOUT_MS)) as RunResult[];
      } catch (err) {
        if (err instanceof Error && /timed out/i.test(err.message)) {
          // Give up on the job if nobody started it. A running one finishes on its own.
          await job.remove().catch(() => undefined);
          throw new QueueTimeoutError();
        }
        throw err;
      }
    },
    async depth() {
      const c = await queue.getJobCounts('waiting', 'active');
      return (c.waiting ?? 0) + (c.active ?? 0);
    },
    async close() {
      await worker.close();
      await events.close();
      await queue.close();
      await Promise.all([queueConn, eventsConn, workerConn].map((c) => c.quit().catch(() => 0)));
    },
  };
}
