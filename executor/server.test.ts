import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { RunResult } from '../lib/executor/judge';
import type { Backend } from './backend';
import { loadConfig } from './config';
import { memoryQueue } from './queue';
import { authorized, createServer } from './server';

const SECRET = 's'.repeat(40);
const ok = (stdout: string): RunResult => ({
  stdout,
  stderr: '',
  exitCode: 0,
  compileError: false,
  limitExceeded: false,
});

let closers: (() => void)[] = [];
afterEach(() => {
  closers.forEach((c) => c());
  closers = [];
});

async function start(backend: Backend, opts = { concurrency: 2, maxPending: 100 }) {
  const server = createServer({ secret: SECRET, queue: memoryQueue(backend, opts) });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  closers.push(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (
    body: unknown,
    headers: Record<string, string> = { Authorization: `Bearer ${SECRET}` },
  ) =>
    fetch(`${base}/v1/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  return { base, post };
}

const echo: Backend = async ({ stdins }) => stdins.map((s) => ok(s));
const valid = { language: 'python', code: 'print(1)', stdins: ['a', 'b'] };

describe('auth', () => {
  it('compares the bearer secret', () => {
    expect(authorized(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(authorized('Bearer nope', SECRET)).toBe(false);
    expect(authorized(SECRET, SECRET)).toBe(false);
    expect(authorized(undefined, SECRET)).toBe(false);
  });

  it('rejects missing or wrong secrets before reading the body', async () => {
    const { post } = await start(echo);
    expect((await post(valid, {})).status).toBe(401);
    expect((await post(valid, { Authorization: 'Bearer wrong' })).status).toBe(401);
  });
});

describe('POST /v1/execute', () => {
  it('returns one result per stdin, in order', async () => {
    const { post } = await start(echo);
    const res = await post(valid);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: RunResult[] };
    expect(body.results.map((r) => r.stdout)).toEqual(['a', 'b']);
  });

  it('rejects bad bodies with 400', async () => {
    const { post } = await start(echo);
    expect((await post('not json')).status).toBe(400);
    expect((await post({ ...valid, language: 'cobol' })).status).toBe(400);
    expect((await post({ ...valid, stdins: [] })).status).toBe(400);
    expect((await post({ ...valid, stdins: Array(101).fill('') })).status).toBe(400);
  });

  it('rejects 1 MB of source at the API', async () => {
    const { post } = await start(echo);
    const res = await post({ ...valid, code: 'x'.repeat(1024 * 1024) });
    expect(res.status).toBe(400);
  });

  it('rejects an oversized body with 413', async () => {
    const { post } = await start(echo);
    const res = await post({ ...valid, stdins: ['y'.repeat(7 * 1024 * 1024)] });
    expect(res.status).toBe(413);
  });

  it('answers 503 when the backend is down and does not leak the reason', async () => {
    const { ExecutorUnavailableError } = await import('../lib/executor/errors');
    const { post } = await start(async () => {
      throw new ExecutorUnavailableError('piston at 10.0.0.5 refused');
    });
    const res = await post(valid);
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain('10.0.0.5');
  });

  it('serves /healthz without a secret and 404s everything else', async () => {
    const { base } = await start(echo);
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
    expect((await fetch(`${base}/v1/anything`)).status).toBe(404);
  });
});

describe('queue', () => {
  it('serves 50 concurrent HTTP submissions, loses none, and respects the concurrency limit', async () => {
    let active = 0;
    let maxActive = 0;
    const backend: Backend = async ({ code }) => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 10));
      active--;
      return [ok(code)];
    };
    const { post } = await start(backend, { concurrency: 3, maxPending: 100 });
    const done = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        post({ language: 'python', code: `c${i}`, stdins: [''] }),
      ),
    );
    expect(done.every((r) => r.status === 200)).toBe(true);
    const outs = await Promise.all(
      done.map(async (r) => ((await r.json()) as { results: RunResult[] }).results[0].stdout),
    );
    expect(outs).toEqual(Array.from({ length: 50 }, (_, i) => `c${i}`));
    expect(maxActive).toBeLessThanOrEqual(3);
  });

  it('starts queued submissions in arrival order', async () => {
    const started: string[] = [];
    const queue = memoryQueue(
      async ({ code }) => {
        started.push(code);
        await new Promise((r) => setTimeout(r, 5));
        return [ok(code)];
      },
      { concurrency: 2, maxPending: 100 },
    );
    const req = (code: string) => ({ language: 'python' as const, code, stdins: [''] });
    await Promise.all(Array.from({ length: 50 }, (_, i) => queue.submit(req(`c${i}`))));
    expect(started).toEqual(Array.from({ length: 50 }, (_, i) => `c${i}`));
  });

  it('answers 429 when the queue is full', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { post } = await start(async () => (await gate, [ok('')]), {
      concurrency: 1,
      maxPending: 1,
    });
    const a = post(valid); // running
    await new Promise((r) => setTimeout(r, 20));
    const b = post(valid); // waiting
    await new Promise((r) => setTimeout(r, 20));
    const c = await post(valid); // over the limit
    expect(c.status).toBe(429);
    release();
    expect((await a).status).toBe(200);
    expect((await b).status).toBe(200);
  });
});

describe('loadConfig', () => {
  it('requires a long secret and a Piston URL', () => {
    expect(() => loadConfig({ PISTON_URL: 'http://x' })).toThrow(/EXECUTOR_SECRET/);
    expect(() => loadConfig({ EXECUTOR_SECRET: 'short', PISTON_URL: 'http://x' })).toThrow(/32/);
    expect(() => loadConfig({ EXECUTOR_SECRET: SECRET })).toThrow(/PISTON_URL/);
  });
  it('binds to loopback by default', () => {
    const c = loadConfig({ EXECUTOR_SECRET: SECRET, PISTON_URL: 'http://localhost:2000/api/v2/' });
    expect(c.host).toBe('127.0.0.1');
    expect(c.pistonUrl).toBe('http://localhost:2000/api/v2');
    expect(c.redisUrl).toBeUndefined();
  });
});
