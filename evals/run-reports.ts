// pnpm eval:reports [--runs 3] [--only id,id] [--model provider:model]
//                   [--concurrency 1] [--notes]
//
// Grades every golden transcript in evals/golden/reports/ N times with the
// real report pipeline (lib/report/generate.ts: live model, quote checks,
// totals in code) and prints agreement with the hand grades, score spread
// and quote validity. --notes appends the result to docs/NOTES.md. The raw
// reports go to evals/results/ (gitignored).
//
// Needs live keys (.env.local), so it is not part of CI. Run under the
// react-server condition (the package script does this) because the report
// modules import 'server-only'.

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import dotenv from 'dotenv';
import type { wrapLanguageModel as WrapLanguageModel } from 'ai';

type LanguageModelV4 = Parameters<typeof WrapLanguageModel>[0]['model'];

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true });
dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const { values: args } = parseArgs({
  options: {
    runs: { type: 'string', default: '3' },
    only: { type: 'string' },
    model: { type: 'string' },
    concurrency: { type: 'string', default: '1' },
    notes: { type: 'boolean', default: false },
  },
});

const KEY_FOR_PROVIDER: Record<string, string> = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  groq: 'GROQ_API_KEY',
  google: 'GOOGLE_GENERATIVE_AI_API_KEY',
};

function positiveInt(raw: string, name: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a positive integer`);
  return n;
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  });
  await Promise.all(workers);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Free tiers (Groq) cap tokens per minute, and the AI SDK's own retries
 * give up within seconds. On a rate-limit error, wait as long as the
 * provider asks ("try again in 9.87s"), or 30 s, and try again.
 */
async function withRateLimitRetry<T>(fn: () => Promise<T>, attempts = 5): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (i >= attempts || !/rate limit|too many requests|\b429\b/i.test(msg)) throw err;
      const asked = /try again in ([\d.]+)\s*(ms|s|m)\b/i.exec(msg);
      const unit = asked?.[2].toLowerCase();
      const waitMs = asked
        ? Number(asked[1]) * (unit === 'ms' ? 1 : unit === 'm' ? 60_000 : 1000) + 1000
        : 30_000;
      console.error(`    rate limited, waiting ${Math.ceil(waitMs / 1000)} s (attempt ${i})`);
      await sleep(waitMs);
    }
  }
}

function istNow(): string {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }).slice(0, 16) + ' IST';
}

function gitSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'unknown';
  }
}

const NOTES_HEADING = '## Report eval (T9)';
const NOTES_INTRO = [
  NOTES_HEADING,
  '',
  'Written by `pnpm eval:reports --notes` (see `evals/README.md`). Each run grades the golden transcripts in `evals/golden/reports/` several times with the live report model. "Exact" compares rubric item scores with the hand grades; "–" means insufficient evidence. Quote validity is the share of model claims whose quotes pass `lib/report/verify.ts`.',
  '',
].join('\n');

async function main() {
  const runs = positiveInt(args.runs!, 'runs');
  const concurrency = positiveInt(args.concurrency!, 'concurrency');
  if (args.model) process.env.AI_MODEL_REPORT = args.model;

  // Imported after the env is loaded and the override is set.
  const { wrapLanguageModel } = await import('ai');
  const { modelFor, modelLabel, resolveModelSpec } = await import('@/lib/ai/models');
  const { reportOutputSchema } = await import('@/lib/report/assemble');
  const { generateReport } = await import('@/lib/report/generate');
  const { RUBRICS } = await import('@/lib/report/rubrics');
  const { verifyClaim } = await import('@/lib/report/verify');
  const golden = await import('./lib/golden');
  const { summarizeAll, summarizeCase } = await import('./lib/metrics');
  const { renderMarkdown } = await import('./lib/markdown');
  type RunRecord = import('./lib/metrics').RunRecord;
  type DroppedClaim = import('./lib/metrics').DroppedClaim;
  type Evidence = import('@/lib/report/evidence').Evidence;

  /** Re-runs the quote checks on the raw output to list what was dropped and why. */
  function droppedClaims(rawText: string | null, evidence: Evidence[]): DroppedClaim[] {
    if (!rawText) return [];
    let parsed;
    try {
      parsed = reportOutputSchema.safeParse(JSON.parse(rawText));
    } catch {
      return [];
    }
    if (!parsed.success) return [];
    const byRef = new Map(evidence.map((e) => [e.ref, e]));
    return parsed.data.items.flatMap((it) =>
      it.claims.flatMap((claim) => {
        const check = verifyClaim(claim, byRef);
        return check.ok ? [] : [{ item: it.key, reason: check.reason, claim }];
      }),
    );
  }

  const spec = resolveModelSpec('report');
  const keyName = KEY_FOR_PROVIDER[spec.provider];
  if (keyName && !process.env[keyName]) {
    throw new Error(`${keyName} is not set (report model is ${modelLabel('report')}).`);
  }

  let cases = golden.loadGoldenSet();
  if (args.only) {
    const ids = args.only.split(',').map((s) => s.trim());
    const unknown = ids.filter((id) => !cases.some((c) => c.id === id));
    if (unknown.length) throw new Error(`Unknown case id(s): ${unknown.join(', ')}`);
    cases = cases.filter((c) => ids.includes(c.id));
  }

  const model = modelLabel('report');
  console.error(`Grading ${cases.length} cases × ${runs} runs with ${model} …`);

  const records = new Map<string, RunRecord[]>(cases.map((c) => [c.id, []]));
  const jobs = cases.flatMap((c) => Array.from({ length: runs }, () => c));
  let done = 0;
  await pool(jobs, concurrency, async (c) => {
    const started = Date.now();
    let rec: RunRecord;
    try {
      // Keep the model's raw JSON so the dropped claims can be inspected.
      let rawText: string | null = null;
      const capturing = wrapLanguageModel({
        model: modelFor('report') as LanguageModelV4,
        middleware: {
          specificationVersion: 'v4',
          wrapGenerate: async ({ doGenerate }) => {
            const result = await doGenerate();
            rawText = result.content.map((p) => (p.type === 'text' ? p.text : '')).join('');
            return result;
          },
        },
      });
      const input = golden.toReportInput(c);
      const out = await withRateLimitRetry(() => generateReport(input, { model: capturing }));
      rec = {
        ok: true,
        ms: Date.now() - started,
        model: out.model == null ? null : model,
        report: out.report,
        dropped: droppedClaims(rawText, out.evidence),
      };
    } catch (err) {
      rec = {
        ok: false,
        ms: Date.now() - started,
        error: err instanceof Error ? err.message : String(err),
      };
    }
    records.get(c.id)!.push(rec);
    done++;
    console.error(
      `  [${done}/${jobs.length}] ${c.id}: ${rec.ok ? `total ${rec.report.total}, ${rec.ms} ms` : `FAILED ${rec.error.slice(0, 120)}`}`,
    );
  });

  const summaries = cases.map((c) =>
    summarizeCase({
      id: c.id,
      covers: c.covers,
      twinOf: c.twinOf,
      grader: c.handGrade.grader,
      rubricId: RUBRICS[c.interviewType].id,
      modelItems: RUBRICS[c.interviewType].items
        .filter((i) => i.scoredBy === 'model')
        .map((i) => i.key),
      hand: golden.handItemScores(c),
      handTotal: golden.handTotal(c),
      handInsufficient: c.handGrade.insufficientEvidence,
      handInjection: c.handGrade.injectionSuspected,
      runs: records.get(c.id)!,
    }),
  );
  const overall = summarizeAll(summaries);
  const markdown = renderMarkdown(
    { date: istNow(), model, runsPerCase: runs, gitSha: gitSha() },
    overall,
    summaries,
  );

  const resultsDir = path.join(process.cwd(), 'evals', 'results');
  fs.mkdirSync(resultsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const rawFile = path.join(resultsDir, `reports-${stamp}.json`);
  fs.writeFileSync(
    rawFile,
    JSON.stringify(
      { model, runs, overall, cases: summaries, raw: Object.fromEntries(records) },
      null,
      2,
    ),
  );

  console.log(markdown);
  console.error(`Raw reports: ${path.relative(process.cwd(), rawFile)}`);

  if (args.notes) {
    const notesFile = path.join(process.cwd(), 'docs', 'NOTES.md');
    const current = fs.readFileSync(notesFile, 'utf8');
    const prefix = current.includes(NOTES_HEADING) ? '\n' : `\n${NOTES_INTRO}\n`;
    fs.appendFileSync(notesFile, `${current.endsWith('\n') ? '' : '\n'}${prefix}${markdown}`);
    console.error('Appended to docs/NOTES.md');
  }

  if (overall.runsFailed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
