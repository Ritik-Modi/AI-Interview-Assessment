import { afterAll, describe, expect, it } from 'vitest';
import type { RunResult } from '../lib/executor/judge';
import { bullQueue, QueueFullError, type SubmissionQueue } from './queue';

// Needs a throwaway Redis, e.g.: TEST_REDIS_URL=redis://127.0.0.1:6390 pnpm test
const url = process.env.TEST_REDIS_URL;
const ok = (stdout: string): RunResult => ({
  stdout,
  stderr: '',
  exitCode: 0,
  compileError: false,
  limitExceeded: false,
});
const req = (code: string) => ({ language: 'python' as const, code, stdins: [''] });

describe.skipIf(!url)('bullQueue (Redis)', () => {
  let q: SubmissionQueue | undefined;
  afterAll(() => q?.close());

  it('returns results, loses none under 50 concurrent submissions, and caps concurrency', async () => {
    let active = 0;
    let maxActive = 0;
    q = await bullQueue(
      async ({ code }) => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 20));
        active--;
        return [ok(code)];
      },
      { redisUrl: url!, concurrency: 3, maxPending: 100, name: 'test-a' },
    );
    const outs = await Promise.all(Array.from({ length: 50 }, (_, i) => q!.submit(req(`c${i}`))));
    expect(outs.map((r) => r[0].stdout)).toEqual(Array.from({ length: 50 }, (_, i) => `c${i}`));
    expect(maxActive).toBeLessThanOrEqual(3);
    expect(await q.depth()).toBe(0);
  }, 30_000);

  it('rejects with QueueFullError past maxPending', async () => {
    const small = await bullQueue(
      () => new Promise<RunResult[]>((r) => setTimeout(() => r([ok('')]), 300)),
      { redisUrl: url!, concurrency: 1, maxPending: 1, name: 'test-b' },
    );
    try {
      const first = small.submit(req('a'));
      await new Promise((r) => setTimeout(r, 100));
      const second = small.submit(req('b'));
      await new Promise((r) => setTimeout(r, 50));
      await expect(small.submit(req('c'))).rejects.toBeInstanceOf(QueueFullError);
      await Promise.all([first, second]);
    } finally {
      await small.close();
    }
  }, 30_000);
});
