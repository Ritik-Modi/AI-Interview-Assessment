import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import { PROMPTS } from './prompts';
import type { Recording } from './lib/data';
import { encodeWav } from './lib/wav';
import { streamOnce } from './run-latency';
import { systemById, type SttSystem } from './vendors/stt';

// A fake Deepgram: answers Finalize with a final transcript after 150 ms.
let wss: WebSocketServer;
let port = 0;
const seen: { binary: number; finalizeAfterBytes: number | null; auth: string | undefined } = { binary: 0, finalizeAfterBytes: null, auth: undefined };

beforeAll(async () => {
  wss = new WebSocketServer({ port: 0 });
  await new Promise<void>((r) => wss.on('listening', () => r()));
  port = (wss.address() as { port: number }).port;
  wss.on('connection', (ws, req) => {
    seen.auth = req.headers.authorization;
    let bytes = 0;
    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        bytes += (data as Buffer).length;
        seen.binary++;
        return;
      }
      const m = JSON.parse(data.toString()) as { type: string };
      if (m.type === 'Finalize') {
        seen.finalizeAfterBytes = bytes;
        setTimeout(() => {
          ws.send(JSON.stringify({ type: 'Results', is_final: true, from_finalize: true, channel: { alternatives: [{ transcript: 'hello world' }] } }));
        }, 150);
      }
    });
  });
});

afterAll(() => {
  wss.close();
});

function recordingFile(): string {
  // 0.3 s silence, 0.6 s tone, 0.5 s silence.
  const s = new Int16Array(Math.round(16000 * 1.4));
  for (let i = 0; i < s.length; i++) {
    const t = i / 16000;
    s[i] = t >= 0.3 && t < 0.9 ? Math.round(8000 * Math.sin(2 * Math.PI * 200 * t)) : 0;
  }
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bakeoff-')), 'p01.wav');
  fs.writeFileSync(file, encodeWav({ sampleRate: 16000, samples: s }));
  return file;
}

describe('streamOnce', () => {
  it('sends finalize at end of speech and times the final transcript', async () => {
    const real = systemById('deepgram')!;
    const fake: SttSystem = {
      ...real,
      stream: (opts) => ({ ...real.stream(opts), url: `ws://127.0.0.1:${port}/v1/listen` }),
    };
    const rec = { sessionId: 'S01-laptop', prompt: PROMPTS[0], wavPath: recordingFile(), reference: 'hello world', session: {} } as unknown as Recording;
    const r = await streamOnce(fake, rec, 'test-key', []);
    expect(r.text).toBe('hello world');
    expect(r.finalizeToFinalMs).toBeGreaterThanOrEqual(140);
    expect(r.finalizeToFinalMs).toBeLessThan(400);
    expect(r.eosSec).toBeCloseTo(0.9, 1);
    expect(seen.auth).toBe('Token test-key');
    // Finalize goes out right after the chunk holding end of speech (0.8–0.9 s, the 9th 100 ms chunk).
    expect(seen.finalizeAfterBytes).toBe(9 * 3200);
  }, 10_000);
});
