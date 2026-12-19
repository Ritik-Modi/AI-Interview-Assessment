// Batch transcription: sends every recording to each STT system and caches
// the transcript under data/results/stt/<system>[+kt]/<session>/<prompt>.json.
// Existing results are skipped, so a re-run only pays for new recordings.
//
//   pnpm bakeoff:stt                       # cost estimate only
//   pnpm bakeoff:stt --yes                 # run sarvam, deepgram, elevenlabs
//   pnpm bakeoff:stt --yes --keyterms      # also the "+kt" runs with keyterms
//   pnpm bakeoff:stt --systems sarvam,sarvam-en --yes
//   pnpm bakeoff:stt --systems mock-a,mock-b --yes   # offline dry run

import fs from 'node:fs';
import path from 'node:path';
import { args, keytermsFor, listRecordings, loadEnv, pool, readJson, RESULTS, writeJson } from './lib/data';
import { decodeWav, durationSec } from './lib/wav';
import { DEFAULT_SYSTEMS, systemById, type SttSystem } from './vendors/stt';

export interface SttResult {
  system: string;
  keyterms: boolean;
  sessionId: string;
  promptId: string;
  text: string;
  ms: number;
  audioSec: number;
  at: string;
  error?: string;
}

export function resultPath(runId: string, sessionId: string, promptId: string): string {
  return path.join(RESULTS, 'stt', runId, sessionId, `${promptId}.json`);
}

async function main() {
  loadEnv();
  const a = args();
  const ids = (a.get('systems') ?? DEFAULT_SYSTEMS.join(',')).split(',').map((s) => s.trim()).filter(Boolean);
  const withKeyterms = a.has('keyterms');
  const onlyKeyterms = a.has('only-keyterms');
  const concurrency = Number(a.get('concurrency') ?? 3);
  const yes = a.has('yes');

  const systems: SttSystem[] = [];
  for (const id of ids) {
    const s = systemById(id);
    if (!s) throw new Error(`unknown system "${id}"`);
    if (s.keyEnv && !process.env[s.keyEnv]) {
      console.log(`skip ${id}: ${s.keyEnv} is not set (add it to .env.local)`);
      continue;
    }
    systems.push(s);
  }

  const recordings = listRecordings();
  if (recordings.length === 0) {
    console.log('No recordings yet. Run `pnpm bakeoff:record` and record some sessions first.');
    return;
  }

  const conditions = onlyKeyterms ? [true] : withKeyterms ? [false, true] : [false];
  type Job = { system: SttSystem; kt: boolean; rec: (typeof recordings)[number]; audioSec: number; out: string };
  const jobs: Job[] = [];
  const durations = new Map<string, number>();
  for (const rec of recordings) {
    durations.set(rec.wavPath, durationSec(decodeWav(fs.readFileSync(rec.wavPath))));
  }
  for (const system of systems) {
    for (const kt of conditions) {
      const runId = kt ? `${system.id}+kt` : system.id;
      for (const rec of recordings) {
        const out = resultPath(runId, rec.sessionId, rec.prompt.id);
        const existing = readJson<SttResult>(out);
        if (existing && !existing.error) continue;
        jobs.push({ system, kt, rec, audioSec: durations.get(rec.wavPath)!, out });
      }
    }
  }

  const byRun = new Map<string, { n: number; min: number; usd: number }>();
  for (const j of jobs) {
    const runId = j.kt ? `${j.system.id}+kt` : j.system.id;
    const e = byRun.get(runId) ?? { n: 0, min: 0, usd: 0 };
    e.n++;
    e.min += j.audioSec / 60;
    e.usd += (j.audioSec / 60) * j.system.usdPerMin * (j.kt ? j.system.keytermSurcharge : 1);
    byRun.set(runId, e);
  }
  console.log(`${recordings.length} recordings, ${jobs.length} new transcriptions to run.`);
  for (const [runId, e] of byRun) {
    console.log(`  ${runId.padEnd(22)} ${String(e.n).padStart(5)} files  ${e.min.toFixed(1).padStart(6)} min  ≈ $${e.usd.toFixed(2)} (₹${(e.usd * 86).toFixed(0)})`);
  }
  if (jobs.length === 0) return;
  if (!yes) {
    console.log('\nList prices, before any free credit. Re-run with --yes to send the audio.');
    return;
  }

  let done = 0;
  let failed = 0;
  // One pool per system so a slow vendor does not hold up the others.
  await Promise.all(
    systems.map((system) =>
      pool(jobs.filter((j) => j.system === system), concurrency, async (j) => {
        const key = j.system.keyEnv ? process.env[j.system.keyEnv]! : '';
        const base = {
          system: j.system.id,
          keyterms: j.kt,
          sessionId: j.rec.sessionId,
          promptId: j.rec.prompt.id,
          audioSec: j.audioSec,
          at: new Date().toISOString(),
        };
        try {
          const r = await j.system.batch(fs.readFileSync(j.rec.wavPath), {
            key,
            keyterms: j.kt ? keytermsFor(j.rec.prompt) : [],
            reference: j.rec.reference ?? j.rec.prompt.text,
          });
          writeJson(j.out, { ...base, text: r.text, ms: Math.round(r.ms) } satisfies SttResult);
        } catch (err) {
          failed++;
          const message = err instanceof Error ? err.message : String(err);
          writeJson(j.out, { ...base, text: '', ms: 0, error: message } satisfies SttResult);
          console.error(`  ${j.system.id} ${j.rec.sessionId}/${j.rec.prompt.id}: ${message}`);
        }
        done++;
        if (done % 20 === 0 || done === jobs.length) console.log(`  ${done}/${jobs.length}`);
      }),
    ),
  );
  console.log(`Done. ${failed} failed (re-run to retry them). Next: pnpm bakeoff:report`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
