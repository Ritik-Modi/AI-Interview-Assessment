// TTS: generates the listening-test clips and measures time to first audio
// byte. Each line is requested `--reps` times (default 3); the first audio is
// kept for the A/B page at /listen, every request is timed.
//
//   pnpm bakeoff:tts --yes
//   pnpm bakeoff:tts --yes --systems mock-tts-a,mock-tts-b
//
// Clips: data/tts/<system>/<line>.<ext>. Timings: data/results/tts/<system>.json.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { args, DATA, loadEnv, RESULTS, writeJson } from './lib/data';
import { DEFAULT_TTS, TTS_LINES, ttsById, type TtsSystem } from './vendors/tts';

export interface TtsTiming {
  lineId: string;
  rep: number;
  firstByteMs: number | null;
  totalMs: number | null;
  bytes: number;
  error?: string;
}

export interface TtsRun {
  system: string;
  label: string;
  location: string;
  host: string;
  at: string;
  timings: TtsTiming[];
}

export const TTS_DIR = path.join(DATA, 'tts');

/** Streamed WAVs carry 0xFFFFFFFF sizes (length unknown up front); write the real ones. */
export function fixWavSizes(buf: Buffer): Buffer {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') return buf;
  const out = Buffer.from(buf);
  out.writeUInt32LE(out.length - 8, 4);
  let off = 12;
  while (off + 8 <= out.length) {
    const id = out.toString('ascii', off, off + 4);
    if (id === 'data') {
      out.writeUInt32LE(out.length - off - 8, off + 4);
      break;
    }
    off += 8 + out.readUInt32LE(off + 4);
  }
  return out;
}

async function timeOne(system: TtsSystem, text: string, key: string): Promise<{ firstByteMs: number; totalMs: number; audio: Buffer }> {
  const t0 = performance.now();
  const res = await system.request(text, key);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let firstByteMs = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.length) {
      if (firstByteMs < 0) firstByteMs = performance.now() - t0;
      parts.push(value);
    }
  }
  if (firstByteMs < 0) throw new Error('empty audio');
  return { firstByteMs, totalMs: performance.now() - t0, audio: Buffer.concat(parts) };
}

async function main() {
  loadEnv();
  const a = args();
  const ids = (a.get('systems') ?? DEFAULT_TTS.join(',')).split(',').map((s) => s.trim());
  const reps = Number(a.get('reps') ?? 3);
  const location = process.env.BAKEOFF_LOCATION || a.get('location') || 'unknown';
  const systems: TtsSystem[] = [];
  for (const id of ids) {
    const s = ttsById(id);
    if (!s) throw new Error(`unknown TTS system "${id}"`);
    if (s.keyEnv && !process.env[s.keyEnv]) {
      console.log(`skip ${s.id}: ${s.keyEnv} is not set`);
    } else if (s.available && !(await s.available())) {
      console.log(`skip ${s.id}: its local server is not running (see tools/bakeoff/README.md)`);
    } else {
      systems.push(s);
    }
  }

  const chars = TTS_LINES.reduce((n, l) => n + l.text.length, 0) * reps;
  for (const s of systems) console.log(`  ${s.id.padEnd(18)} ${chars} characters ≈ ₹${((chars / 1000) * s.inrPer1kChars).toFixed(1)}`);
  if (!a.has('yes')) {
    console.log('Re-run with --yes to generate the clips.');
    return;
  }

  for (const s of systems) {
    const key = s.keyEnv ? process.env[s.keyEnv]! : '';
    const timings: TtsTiming[] = [];
    // One warm-up request so the first timed call does not pay for TLS setup.
    await timeOne(s, 'Hello.', key).catch(() => undefined);
    for (const line of TTS_LINES) {
      for (let rep = 0; rep < reps; rep++) {
        try {
          const r = await timeOne(s, line.text, key);
          timings.push({ lineId: line.id, rep, firstByteMs: Math.round(r.firstByteMs), totalMs: Math.round(r.totalMs), bytes: r.audio.length });
          if (rep === 0) {
            const file = path.join(TTS_DIR, s.id, `${line.id}.${s.ext}`);
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, s.ext === 'wav' ? fixWavSizes(r.audio) : r.audio);
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          timings.push({ lineId: line.id, rep, firstByteMs: null, totalMs: null, bytes: 0, error: message });
          console.error(`  ${s.id} ${line.id}: ${message}`);
        }
      }
    }
    const run: TtsRun = { system: s.id, label: s.label, location, host: os.hostname().replace(/\..*$/, ''), at: new Date().toISOString(), timings };
    writeJson(path.join(RESULTS, 'tts', `${s.id}.json`), run);
    const ok = timings.filter((t) => t.firstByteMs !== null).map((t) => t.firstByteMs!).sort((x, y) => x - y);
    console.log(`  ${s.id}: ${ok.length}/${timings.length} ok, median first byte ${ok[Math.floor(ok.length / 2)] ?? '-'} ms`);
  }
  console.log('Clips are ready. Open /listen on the bake-off server (pnpm bakeoff:record) for the A/B test.');
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
