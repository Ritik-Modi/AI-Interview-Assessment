// Streaming latency: plays recordings to each vendor's WebSocket in real
// time, as the voice worker will, and measures how long the final
// transcript takes after end of speech.
//
// End of speech is found from the audio (lib/wav.ts speechBounds). At that
// moment the script sends the vendor's finalize message (Deepgram Finalize,
// Sarvam speech_end, ElevenLabs commit), just as our own VAD and turn
// detector will in T11. "finalize → final" is the vendor's share of the
// end-of-speech → first-audio budget; TTS first byte comes from run-tts.ts.
// Our VAD hangover and the LLM are measured in T11.
//
//   pnpm bakeoff:latency --yes                       # 5 prompts per session
//   pnpm bakeoff:latency --yes --prompts all
//   pnpm bakeoff:latency --yes --systems mock-a,mock-b
//
// Run it from where users are (Jaipur), on a normal connection. Results go
// to data/results/latency/<system>/<session>/<prompt>.json.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { args, keytermsFor, listRecordings, loadEnv, readJson, RESULTS, writeJson, type Recording } from './lib/data';
import { decodeWav, durationSec, pcmBytes, speechBounds, to16k } from './lib/wav';
import { DEFAULT_SYSTEMS, mockTranscript, systemById, type StreamAdapter, type SttSystem } from './vendors/stt';

const CHUNK_MS = 100;
const CHUNK_BYTES = (16000 * 2 * CHUNK_MS) / 1000;
const DEFAULT_PROMPTS = ['p02', 'p05', 'p08', 'p11', 'p15'];
const ANSWER_TIMEOUT_MS = 10_000;

export interface LatencyResult {
  system: string;
  sessionId: string;
  promptId: string;
  location: string;
  host: string;
  keyterms: boolean;
  /** WebSocket open, from the connect call. */
  connectMs: number;
  /** Open → vendor "ready" event (0 if the vendor has none). */
  readyMs: number;
  /** First audio chunk → first partial transcript. */
  firstPartialMs: number | null;
  /** Finalize message sent → final transcript received. */
  finalizeToFinalMs: number | null;
  eosSec: number;
  audioSec: number;
  text: string;
  at: string;
  error?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

export async function streamOnce(system: SttSystem, rec: Recording, key: string, keyterms: string[]): Promise<Omit<LatencyResult, 'system' | 'sessionId' | 'promptId' | 'location' | 'host' | 'keyterms' | 'at'>> {
  const pcm = to16k(decodeWav(fs.readFileSync(rec.wavPath)));
  const bytes = pcmBytes(pcm);
  const bounds = speechBounds(pcm);
  const audioSec = durationSec(pcm);
  const eosSec = bounds?.endSec ?? audioSec;
  const eosByte = Math.round(eosSec * 16000) * 2;
  const adapter = system.stream({ key, keyterms, reference: rec.reference ?? rec.prompt.text });

  if (system.vendor === 'mock') {
    const delay = Number(new URL(adapter.url).searchParams.get('delay') ?? 300);
    const jitter = (rec.prompt.id.charCodeAt(2) % 7) * 20;
    return {
      connectMs: 40, readyMs: 0, firstPartialMs: 250 + jitter, finalizeToFinalMs: delay + jitter,
      eosSec, audioSec, text: mockTranscript(rec.reference ?? rec.prompt.text, system.id),
    };
  }

  return new Promise((resolve, reject) => {
    const tConnect = performance.now();
    const ws = new WebSocket(adapter.url, { headers: adapter.headers });
    let connectMs = 0;
    let readyMs = 0;
    let tOpen = 0;
    let tAudioStart = 0;
    let tFinalize = 0;
    let firstPartialMs: number | null = null;
    let finalizeToFinalMs: number | null = null;
    const finals: string[] = [];
    let readyResolve: (() => void) | null = null;
    const ready = new Promise<void>((r) => (readyResolve = r));
    let answered: (() => void) | null = null;
    const answer = new Promise<void>((r) => (answered = r));
    let failed = false;

    const fail = (msg: string) => {
      if (failed) return;
      failed = true;
      try { ws.close(); } catch { /* ignore */ }
      reject(new Error(msg));
    };
    const send = (msgs: (string | Buffer)[]) => {
      for (const m of msgs) if (ws.readyState === WebSocket.OPEN) ws.send(m);
    };

    ws.on('unexpected-response', (_req, res) => fail(`${system.id}: HTTP ${res.statusCode} on connect`));
    ws.on('error', (err) => fail(`${system.id}: ${err.message}`));
    ws.on('close', (code, reason) => {
      if (finalizeToFinalMs === null) fail(`${system.id}: socket closed (${code} ${reason.toString()}) before the final transcript`);
    });
    ws.on('message', (data) => {
      const now = performance.now();
      let ev;
      try {
        ev = adapter.parse(data.toString());
      } catch {
        return; // non-JSON frame
      }
      if (ev.error) return fail(`${system.id}: ${ev.error}`);
      if (ev.ready) {
        readyMs = now - tOpen;
        readyResolve?.();
      }
      if (ev.partial && firstPartialMs === null && tAudioStart) firstPartialMs = now - tAudioStart;
      if (ev.finalText !== undefined && ev.finalText.trim()) finals.push(ev.finalText.trim());
      if (ev.answersFinalize && tFinalize && finalizeToFinalMs === null) {
        finalizeToFinalMs = now - tFinalize;
        answered?.();
      }
    });

    ws.on('open', async () => {
      tOpen = performance.now();
      connectMs = tOpen - tConnect;
      send(adapter.onOpen());
      if (adapter.waitForReady) {
        const timedOut = await Promise.race([ready.then(() => false), sleep(10_000).then(() => true)]);
        if (timedOut) return fail(`${system.id}: no session start within 10 s`);
      }
      await play(adapter, bytes, eosByte, send, (t) => (tAudioStart = t), (t) => (tFinalize = t), () => finalizeToFinalMs !== null || failed);
      // Keep the line alive with silence until the answer arrives.
      const deadline = performance.now() + ANSWER_TIMEOUT_MS;
      while (finalizeToFinalMs === null && !failed && performance.now() < deadline) {
        send([adapter.audio(Buffer.alloc(CHUNK_BYTES))]);
        await Promise.race([answer, sleep(CHUNK_MS)]);
      }
      if (failed) return;
      if (finalizeToFinalMs === null) return fail(`${system.id}: no final transcript within ${ANSWER_TIMEOUT_MS / 1000} s of finalize`);
      send(adapter.close());
      await sleep(200);
      ws.close();
      resolve({ connectMs, readyMs, firstPartialMs, finalizeToFinalMs, eosSec, audioSec, text: finals.join(' ') });
    });
  });
}

/** Sends audio in real time; at the chunk that holds end of speech, sends finalize instead. */
async function play(
  adapter: StreamAdapter,
  bytes: Buffer,
  eosByte: number,
  send: (m: (string | Buffer)[]) => void,
  onStart: (t: number) => void,
  onFinalize: (t: number) => void,
  stop: () => boolean,
): Promise<void> {
  const t0 = performance.now();
  onStart(t0);
  let finalized = false;
  for (let i = 0, off = 0; off < bytes.length; i++, off += CHUNK_BYTES) {
    if (stop()) return;
    await sleep(t0 + i * CHUNK_MS - performance.now());
    const chunk = bytes.subarray(off, Math.min(off + CHUNK_BYTES, bytes.length));
    if (!finalized && off + CHUNK_BYTES >= eosByte) {
      send(adapter.finalize(chunk));
      onFinalize(performance.now());
      finalized = true;
    } else {
      send([adapter.audio(chunk)]);
    }
  }
  if (!finalized) {
    send(adapter.finalize(Buffer.alloc(CHUNK_BYTES)));
    onFinalize(performance.now());
  }
}

async function main() {
  loadEnv();
  const a = args();
  const ids = (a.get('systems') ?? DEFAULT_SYSTEMS.join(',')).split(',').map((s) => s.trim());
  const promptArg = a.get('prompts') ?? DEFAULT_PROMPTS.join(',');
  const withKeyterms = a.has('keyterms');
  const location = process.env.BAKEOFF_LOCATION || a.get('location') || 'unknown';
  const host = os.hostname().replace(/\..*$/, '');

  const systems = ids.map((id) => {
    const s = systemById(id);
    if (!s) throw new Error(`unknown system "${id}"`);
    return s;
  }).filter((s) => {
    if (s.keyEnv && !process.env[s.keyEnv]) {
      console.log(`skip ${s.id}: ${s.keyEnv} is not set`);
      return false;
    }
    return true;
  });

  const recordings = listRecordings().filter((r) => promptArg === 'all' || promptArg.split(',').includes(r.prompt.id));
  const runId = (s: SttSystem) => (withKeyterms ? `${s.id}+kt` : s.id);
  const out = (s: SttSystem, r: Recording) => path.join(RESULTS, 'latency', runId(s), r.sessionId, `${r.prompt.id}.json`);
  const todo = systems.map((s) => ({ s, recs: recordings.filter((r) => !readJson<LatencyResult>(out(s, r))?.finalizeToFinalMs) }));
  const totalSec = todo.reduce((sum, t) => sum + t.recs.reduce((x, r) => x + durationSec(decodeWav(fs.readFileSync(r.wavPath))), 0), 0);
  console.log(`${recordings.length} recordings × ${systems.length} systems; ${(totalSec / 60).toFixed(1)} audio-minutes to stream (billed as streaming).`);
  console.log(`Location tag: ${location} (set BAKEOFF_LOCATION=jaipur-home-wifi or similar).`);
  if (!a.has('yes')) {
    console.log('Re-run with --yes to start. Systems run in parallel, one stream each.');
    return;
  }

  await Promise.all(todo.map(async ({ s, recs }) => {
    let i = 0;
    for (const r of recs) {
      i++;
      const base = { system: s.id, sessionId: r.sessionId, promptId: r.prompt.id, location, host, keyterms: withKeyterms, at: new Date().toISOString() };
      try {
        const key = s.keyEnv ? process.env[s.keyEnv]! : '';
        const res = await streamOnce(s, r, key, withKeyterms ? keytermsFor(r.prompt) : []);
        const round = (n: number | null) => (n === null ? null : Math.round(n));
        writeJson(out(s, r), {
          ...base, ...res,
          connectMs: Math.round(res.connectMs), readyMs: Math.round(res.readyMs),
          firstPartialMs: round(res.firstPartialMs), finalizeToFinalMs: round(res.finalizeToFinalMs),
        } satisfies LatencyResult);
        console.log(`  ${s.id} ${i}/${recs.length} ${r.sessionId}/${r.prompt.id}: ${Math.round(res.finalizeToFinalMs ?? -1)} ms`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        writeJson(out(s, r), { ...base, connectMs: 0, readyMs: 0, firstPartialMs: null, finalizeToFinalMs: null, eosSec: 0, audioSec: 0, text: '', error: message } satisfies LatencyResult);
        console.error(`  ${s.id} ${r.sessionId}/${r.prompt.id}: ${message}`);
      }
    }
  }));
  console.log('Done. Next: pnpm bakeoff:report');
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
