// =====================================================================
// server.ts — the executor HTTP API (plain node:http).
//
//   GET  /healthz     no auth; says only "ok"
//   POST /v1/execute  Bearer EXECUTOR_SECRET; body per lib/executor/protocol.ts
//
// Errors: 401 bad secret, 400 bad body, 413 too big, 429 queue full,
// 503 backend down, 504 waited too long.
// =====================================================================

import crypto from 'node:crypto';
import http from 'node:http';
import { ExecutorUnavailableError } from '../lib/executor/errors';
import { EXECUTOR_LIMITS, executeRequestSchema } from '../lib/executor/protocol';
import { QueueFullError, QueueTimeoutError, type SubmissionQueue } from './queue';

/** Hard cap on the request body: code + all stdins + JSON overhead. */
const MAX_BODY_BYTES = EXECUTOR_LIMITS.maxTotalStdinBytes + 2 * EXECUTOR_LIMITS.maxCodeBytes;

const sha = (s: string) => crypto.createHash('sha256').update(s).digest();

export function authorized(header: string | undefined, secret: string): boolean {
  const match = /^Bearer (.+)$/.exec(header ?? '');
  if (!match) return false;
  // Hash both sides so the comparison is constant-length and constant-time.
  return crypto.timingSafeEqual(sha(match[1]), sha(secret));
}

class BodyTooLargeError extends Error {}

// Past the cap we keep reading but throw the bytes away, so the client gets
// a clean 413 instead of a broken pipe. Only callers with the secret get here.
async function readBody(req: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk as Buffer);
  }
  if (size > MAX_BODY_BYTES) throw new BodyTooLargeError();
  return Buffer.concat(chunks).toString('utf8');
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(json),
  });
  res.end(json);
}

export function createServer(opts: { secret: string; queue: SubmissionQueue }): http.Server {
  return http.createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/healthz') return send(res, 200, { ok: true });

      if (req.method !== 'POST' || req.url !== '/v1/execute') {
        return send(res, 404, { error: 'Not found' });
      }
      if (!authorized(req.headers.authorization, opts.secret)) {
        return send(res, 401, { error: 'Unauthorized' });
      }

      let raw: string;
      try {
        raw = await readBody(req);
      } catch (err) {
        if (err instanceof BodyTooLargeError) {
          return send(res, 413, { error: 'Request too large' });
        }
        throw err;
      }

      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        return send(res, 400, { error: 'Body must be JSON' });
      }
      const parsed = executeRequestSchema.safeParse(json);
      if (!parsed.success) {
        return send(res, 400, { error: parsed.error.issues[0]?.message ?? 'Invalid body' });
      }
      const totalStdin = parsed.data.stdins.reduce((n, s) => n + Buffer.byteLength(s), 0);
      if (totalStdin > EXECUTOR_LIMITS.maxTotalStdinBytes) {
        return send(res, 413, { error: 'stdin is too large' });
      }

      const results = await opts.queue.submit(parsed.data);
      return send(res, 200, { results });
    } catch (err) {
      if (err instanceof QueueFullError) {
        res.setHeader('Retry-After', '5');
        return send(res, 429, { error: 'Queue is full' });
      }
      if (err instanceof QueueTimeoutError) return send(res, 504, { error: 'Timed out in queue' });
      if (err instanceof ExecutorUnavailableError) {
        console.error('[executor] backend unavailable:', err.message);
        return send(res, 503, { error: 'Runner unavailable' });
      }
      // Never log code or stdin; the message alone is enough.
      console.error('[executor] error:', err instanceof Error ? err.message : 'unknown');
      return send(res, 500, { error: 'Execution failed' });
    }
  });
}
