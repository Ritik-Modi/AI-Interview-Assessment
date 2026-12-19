// Builds the bake-off result tables from data/results and data/votes.jsonl.
//
//   pnpm bakeoff:report            # prints Markdown, writes data/report.md and data/report.json
//   pnpm bakeoff:report --notes    # also appends the tables to docs/NOTES.md
//
// WER is corpus-level (all errors / all reference words) per prompt kind.
// Hinglish prompts use the loose romanised key (lib/normalize.ts looseKey),
// so "है" and "hai" count as the same word.

import fs from 'node:fs';
import path from 'node:path';
import { PROMPTS } from './prompts';
import { args, DATA, listRecordings, loadTerms, readJson, RESULTS, type Recording } from './lib/data';
import { errorsOf, numberAccuracy, percentile, termRecall, wer } from './lib/score';
import type { LatencyResult } from './run-latency';
import type { SttResult } from './run-stt';
import type { TtsRun } from './run-tts';
import { systemById } from './vendors/stt';
import { ttsById } from './vendors/tts';

/** Latency budget behind the M1 exit (p50 voice-to-voice under 1.2 s); our split, not a vendor number. */
export const BUDGET = { sttFinalMs: 400, ttsFirstByteMs: 350 };

type Bucket = 'read-en' | 'read-hinglish' | 'free-en' | 'free-hinglish';

export function bucketOf(rec: Pick<Recording, 'prompt'>): Bucket {
  const p = rec.prompt;
  if (p.kind === 'read-en') return 'read-en';
  if (p.kind === 'read-hinglish') return 'read-hinglish';
  return p.hinglish ? 'free-hinglish' : 'free-en';
}

interface Acc {
  errors: number;
  words: number;
}
const rate = (a: Acc | undefined) => (a && a.words ? a.errors / a.words : null);
const add = (m: Map<string, Acc>, k: string, errors: number, words: number) => {
  const a = m.get(k) ?? { errors: 0, words: 0 };
  a.errors += errors;
  a.words += words;
  m.set(k, a);
};

export interface SttSummary {
  run: string;
  label: string;
  files: number;
  failed: number;
  wer: Partial<Record<Bucket, number | null>>;
  werByDevice: Record<string, number | null>;
  werByRegion: Record<string, number | null>;
  termRecall: number | null;
  termsExpected: number;
  numberAccuracy: number | null;
  numbersExpected: number;
  topMissed: [string, number][];
}

function runLabel(run: string): string {
  const [id, kt] = run.split('+');
  return (systemById(id)?.label ?? id) + (kt ? ' + keyterms' : '');
}

export function summariseStt(run: string, recordings: Recording[], results: Map<string, SttResult>): SttSummary {
  const terms = loadTerms();
  const byBucket = new Map<string, Acc>();
  const byDevice = new Map<string, Acc>();
  const byRegion = new Map<string, Acc>();
  const termAcc = { hit: 0, n: 0 };
  const numAcc = { hit: 0, n: 0 };
  const missed = new Map<string, number>();
  let files = 0;
  let failed = 0;
  for (const rec of recordings) {
    const r = results.get(`${rec.sessionId}/${rec.prompt.id}`);
    if (!r) continue;
    files++;
    if (r.error) {
      failed++;
      continue;
    }
    if (!rec.reference) continue;
    const bucket = bucketOf(rec);
    const loose = rec.prompt.hinglish;
    const c = wer(rec.reference, r.text, loose);
    add(byBucket, bucket, errorsOf(c), c.refWords);
    if (bucket === 'read-en') {
      add(byDevice, rec.session.device, errorsOf(c), c.refWords);
      add(byRegion, rec.session.region || 'unknown', errorsOf(c), c.refWords);
    }
    const t = termRecall(rec.reference, r.text, terms);
    termAcc.hit += t.recalled.length;
    termAcc.n += t.expected.length;
    for (const m of t.missed) missed.set(m, (missed.get(m) ?? 0) + 1);
    const n = numberAccuracy(rec.reference, r.text);
    numAcc.hit += n.matched.length;
    numAcc.n += n.expected.length;
  }
  return {
    run,
    label: runLabel(run),
    files,
    failed,
    wer: Object.fromEntries((['read-en', 'read-hinglish', 'free-en', 'free-hinglish'] as Bucket[]).map((b) => [b, rate(byBucket.get(b))])),
    werByDevice: Object.fromEntries([...byDevice].map(([k, v]) => [k, rate(v)])),
    werByRegion: Object.fromEntries([...byRegion].map(([k, v]) => [k, rate(v)])),
    termRecall: termAcc.n ? termAcc.hit / termAcc.n : null,
    termsExpected: termAcc.n,
    numberAccuracy: numAcc.n ? numAcc.hit / numAcc.n : null,
    numbersExpected: numAcc.n,
    topMissed: [...missed].sort((a, b) => b[1] - a[1]).slice(0, 8),
  };
}

export interface LatencySummary {
  run: string;
  label: string;
  n: number;
  failed: number;
  finalP50: number | null;
  finalP90: number | null;
  partialP50: number | null;
  connectP50: number | null;
  streamWerReadEn: number | null;
  locations: string[];
}

export function summariseLatency(run: string, recordings: Recording[], results: LatencyResult[]): LatencySummary {
  const ok = results.filter((r) => r.finalizeToFinalMs !== null && !r.error);
  const acc: Acc = { errors: 0, words: 0 };
  for (const r of ok) {
    const rec = recordings.find((x) => x.sessionId === r.sessionId && x.prompt.id === r.promptId);
    if (!rec?.reference || rec.prompt.kind !== 'read-en') continue;
    const c = wer(rec.reference, r.text);
    acc.errors += errorsOf(c);
    acc.words += c.refWords;
  }
  return {
    run,
    label: runLabel(run),
    n: ok.length,
    failed: results.length - ok.length,
    finalP50: percentile(ok.map((r) => r.finalizeToFinalMs!), 50),
    finalP90: percentile(ok.map((r) => r.finalizeToFinalMs!), 90),
    partialP50: percentile(ok.filter((r) => r.firstPartialMs !== null).map((r) => r.firstPartialMs!), 50),
    connectP50: percentile(ok.map((r) => r.connectMs), 50),
    streamWerReadEn: rate(acc),
    locations: [...new Set(results.map((r) => r.location))],
  };
}

export interface Vote {
  listener: string;
  lineId: string;
  a: string;
  b: string;
  choice: 'a' | 'b' | 'same';
  mispronouncedA: boolean;
  mispronouncedB: boolean;
}

export interface TtsSummary {
  system: string;
  label: string;
  n: number;
  failed: number;
  firstByteP50: number | null;
  firstByteP90: number | null;
  wins: number;
  ties: number;
  losses: number;
  mispronouncedRate: number | null;
  listeners: number;
}

export function summariseTts(run: TtsRun | null, system: string, votes: Vote[]): TtsSummary {
  const ok = run?.timings.filter((t) => t.firstByteMs !== null) ?? [];
  let wins = 0, ties = 0, losses = 0, mis = 0, heard = 0;
  const listeners = new Set<string>();
  for (const v of votes) {
    const side = v.a === system ? 'a' : v.b === system ? 'b' : null;
    if (!side) continue;
    listeners.add(v.listener);
    heard++;
    if (side === 'a' ? v.mispronouncedA : v.mispronouncedB) mis++;
    if (v.choice === 'same') ties++;
    else if (v.choice === side) wins++;
    else losses++;
  }
  return {
    system,
    label: ttsById(system)?.label ?? system,
    n: ok.length,
    failed: (run?.timings.length ?? 0) - ok.length,
    firstByteP50: percentile(ok.map((t) => t.firstByteMs!), 50),
    firstByteP90: percentile(ok.map((t) => t.firstByteMs!), 90),
    wins,
    ties,
    losses,
    mispronouncedRate: heard ? mis / heard : null,
    listeners: listeners.size,
  };
}

// --- Markdown ----------------------------------------------------------------

const pct = (x: number | null | undefined) => (x === null || x === undefined ? '–' : `${(x * 100).toFixed(1)}%`);
const ms = (x: number | null | undefined) => (x === null || x === undefined ? '–' : `${Math.round(x)} ms`);

export function renderMarkdown(input: {
  recordings: Recording[];
  stt: SttSummary[];
  latency: LatencySummary[];
  tts: TtsSummary[];
  generatedAt: string;
}): string {
  const { recordings, stt, latency, tts } = input;
  const sessions = new Set(recordings.map((r) => r.sessionId));
  const speakers = new Set(recordings.map((r) => r.session.speaker));
  const devices = new Map<string, number>();
  const regions = new Map<string, number>();
  for (const s of sessions) {
    const r = recordings.find((x) => x.sessionId === s)!;
    devices.set(r.session.device, (devices.get(r.session.device) ?? 0) + 1);
    regions.set(r.session.region || 'unknown', (regions.get(r.session.region || 'unknown') ?? 0) + 1);
  }
  const freeWithRef = recordings.filter((r) => r.prompt.kind === 'free' && r.reference).length;
  const freeTotal = recordings.filter((r) => r.prompt.kind === 'free').length;
  const lines: string[] = [];
  lines.push(`Generated ${input.generatedAt} by \`pnpm bakeoff:report\`.`);
  lines.push('');
  lines.push(`**Test set:** ${speakers.size} speakers, ${sessions.size} sessions (${[...devices].map(([k, v]) => `${v} ${k}`).join(', ') || 'none'}), ` +
    `${recordings.length} recordings. Regions: ${[...regions].map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}. ` +
    `Free answers with a typed reference: ${freeWithRef} of ${freeTotal}.`);
  lines.push('');

  if (stt.length) {
    lines.push('#### Accuracy (batch, whole file)');
    lines.push('');
    lines.push('| System | WER read EN | WER read Hinglish* | WER free EN | WER free Hinglish* | Tech-term recall | Number accuracy | Files (failed) |');
    lines.push('|---|---|---|---|---|---|---|---|');
    for (const s of stt) {
      lines.push(`| ${s.label} | ${pct(s.wer['read-en'])} | ${pct(s.wer['read-hinglish'])} | ${pct(s.wer['free-en'])} | ${pct(s.wer['free-hinglish'])} | ` +
        `${pct(s.termRecall)} (${s.termsExpected}) | ${pct(s.numberAccuracy)} (${s.numbersExpected}) | ${s.files} (${s.failed}) |`);
    }
    lines.push('');
    lines.push('\\* Hinglish WER compares a loose romanised key (Devanagari transliterated, vowels and "h" dropped), so it measures words, not spelling. Lower WER is better; recall and accuracy count terms and numbers in the reference that also appear in the transcript.');
    lines.push('');
    const deviceKeys = [...new Set(stt.flatMap((s) => Object.keys(s.werByDevice)))].sort();
    const regionKeys = [...new Set(stt.flatMap((s) => Object.keys(s.werByRegion)))].sort();
    if (deviceKeys.length || regionKeys.length) {
      lines.push('Read-EN WER by device and region:');
      lines.push('');
      lines.push(`| System | ${[...deviceKeys, ...regionKeys].join(' | ')} |`);
      lines.push(`|---|${[...deviceKeys, ...regionKeys].map(() => '---').join('|')}|`);
      for (const s of stt) {
        lines.push(`| ${s.label} | ${[...deviceKeys.map((k) => pct(s.werByDevice[k])), ...regionKeys.map((k) => pct(s.werByRegion[k]))].join(' | ')} |`);
      }
      lines.push('');
    }
    lines.push('Most-missed tech terms:');
    lines.push('');
    for (const s of stt) {
      lines.push(`- ${s.label}: ${s.topMissed.map(([t, n]) => `${t} (${n})`).join(', ') || 'none'}`);
    }
    lines.push('');
  }

  if (latency.length) {
    lines.push('#### Streaming latency');
    lines.push('');
    lines.push(`From ${[...new Set(latency.flatMap((l) => l.locations))].join(', ')}. "Finalize → final" starts when our end-of-speech signal is sent and ends at the final transcript. Budget for the 1.2 s M1 target: ${BUDGET.sttFinalMs} ms.`);
    lines.push('');
    lines.push('| System | Finalize → final p50 | p90 | First partial p50 | Connect p50 | Streaming WER read EN | Runs (failed) |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const l of latency) {
      const flag = l.finalP50 !== null && l.finalP50 > BUDGET.sttFinalMs ? ' ⚠' : '';
      lines.push(`| ${l.label} | ${ms(l.finalP50)}${flag} | ${ms(l.finalP90)} | ${ms(l.partialP50)} | ${ms(l.connectP50)} | ${pct(l.streamWerReadEn)} | ${l.n} (${l.failed}) |`);
    }
    lines.push('');
  }

  if (tts.length) {
    lines.push('#### TTS');
    lines.push('');
    lines.push(`Budget for first byte: ${BUDGET.ttsFirstByteMs} ms. Preference is from the blind A/B page (/listen).`);
    lines.push('');
    lines.push('| System | First byte p50 | p90 | Preferred / same / other | Marked mispronounced | Listeners |');
    lines.push('|---|---|---|---|---|---|');
    for (const t of tts) {
      const flag = t.firstByteP50 !== null && t.firstByteP50 > BUDGET.ttsFirstByteMs ? ' ⚠' : '';
      lines.push(`| ${t.label} | ${ms(t.firstByteP50)}${flag} | ${ms(t.firstByteP90)} | ${t.wins} / ${t.ties} / ${t.losses} | ${pct(t.mispronouncedRate)} | ${t.listeners} |`);
    }
    lines.push('');
  }

  const sttRuns = latency.filter((l) => l.finalP50 !== null);
  const ttsRuns = tts.filter((t) => t.firstByteP50 !== null);
  if (sttRuns.length && ttsRuns.length) {
    lines.push('#### Vendor share of end-of-speech → first audio (sum of medians, LLM and our VAD hangover excluded)');
    lines.push('');
    lines.push(`| STT \\ TTS | ${ttsRuns.map((t) => t.label).join(' | ')} |`);
    lines.push(`|---|${ttsRuns.map(() => '---').join('|')}|`);
    for (const l of sttRuns) lines.push(`| ${l.label} | ${ttsRuns.map((t) => ms(l.finalP50! + t.firstByteP50!)).join(' | ')} |`);
    lines.push('');
  }
  return lines.join('\n');
}

// --- Main --------------------------------------------------------------------

function readDirJson<T>(dir: string): T[] {
  if (!fs.existsSync(dir)) return [];
  const out: T[] = [];
  for (const session of fs.readdirSync(dir)) {
    const sdir = path.join(dir, session);
    if (!fs.statSync(sdir).isDirectory()) continue;
    for (const f of fs.readdirSync(sdir)) if (f.endsWith('.json')) out.push(readJson<T>(path.join(sdir, f))!);
  }
  return out;
}

function main() {
  const a = args();
  const recordings = listRecordings();
  const sttDir = path.join(RESULTS, 'stt');
  const latDir = path.join(RESULTS, 'latency');
  const ttsDir = path.join(RESULTS, 'tts');

  const stt = (fs.existsSync(sttDir) ? fs.readdirSync(sttDir).sort() : []).map((run) => {
    const results = new Map(readDirJson<SttResult>(path.join(sttDir, run)).map((r) => [`${r.sessionId}/${r.promptId}`, r]));
    return summariseStt(run, recordings, results);
  });
  const latency = (fs.existsSync(latDir) ? fs.readdirSync(latDir).sort() : []).map((run) =>
    summariseLatency(run, recordings, readDirJson<LatencyResult>(path.join(latDir, run))));
  const votesFile = path.join(DATA, 'votes.jsonl');
  const votes: Vote[] = fs.existsSync(votesFile)
    ? fs.readFileSync(votesFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Vote)
    : [];
  const ttsRuns = fs.existsSync(ttsDir) ? fs.readdirSync(ttsDir).filter((f) => f.endsWith('.json')).sort() : [];
  const tts = ttsRuns.map((f) => summariseTts(readJson<TtsRun>(path.join(ttsDir, f)), f.replace(/\.json$/, ''), votes));

  const generatedAt = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) + ' IST';
  const md = renderMarkdown({ recordings, stt, latency, tts, generatedAt });
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, 'report.md'), md + '\n');
  fs.writeFileSync(path.join(DATA, 'report.json'), JSON.stringify({ generatedAt, prompts: PROMPTS.length, stt, latency, tts }, null, 2) + '\n');
  console.log(md);

  if (a.has('notes')) {
    const notes = path.resolve(__dirname, '../../docs/NOTES.md');
    fs.appendFileSync(notes, `\n### Bake-off run, ${generatedAt}\n\n${md}\n`);
    console.log(`\nAppended to ${notes}. Add the recommendation under it.`);
  }
}

if (require.main === module) main();
