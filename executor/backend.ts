// =====================================================================
// backend.ts — runs one submission against all its inputs on Piston.
//
//  - Python and JavaScript: ONE Piston execution per submission. A harness
//    (executor/harness/run.*) runs the program once per input in child
//    processes with their own limits and prints all results as JSON.
//  - C++ and Java: Piston compiles on every call, so a harness can't share a
//    compile. We compile on the first input (stop there on a compile error),
//    then run the rest with a few calls at a time.
// =====================================================================

import fs from 'node:fs';
import { ExecutorUnavailableError } from '../lib/executor/errors';
import type { RunResult } from '../lib/executor/judge';
import {
  EXECUTOR_LIMITS,
  runResultSchema,
  type ExecuteRequest,
  type ExecutorLanguage,
} from '../lib/executor/protocol';
import { z } from 'zod';

export type Backend = (req: ExecuteRequest) => Promise<RunResult[]>;

type PistonStage = {
  stdout: string;
  stderr: string;
  code: number | null;
  signal: string | null;
  status?: string | null;
};
type PistonResponse = { run: PistonStage; compile?: PistonStage };

const LIMIT_STATUSES = new Set(['TO', 'OL', 'EL']);
const hitLimit = (s: PistonStage) =>
  s.signal === 'SIGKILL' || (s.status != null && LIMIT_STATUSES.has(s.status));

const PISTON_LANG: Record<ExecutorLanguage, string> = {
  python: 'python',
  javascript: 'javascript',
  java: 'java',
  cpp: 'c++',
};

/** Tests per Piston call for compiled languages. */
const COMPILED_CONCURRENCY = 4;
/** After this many limit hits the harness stops running the rest of the tests. */
const MAX_LIMIT_HITS = 3;
/** Wall time the harness itself gets on top of the per-test limits. */
const HARNESS_SLACK_MS = 5_000;

const harnessSource = (file: string) =>
  fs.readFileSync(new URL(`./harness/${file}`, import.meta.url), 'utf8');

type PistonFile = { name?: string; content: string };

async function pistonExecute(
  pistonUrl: string,
  body: {
    language: string;
    files: PistonFile[];
    stdin: string;
    runTimeoutMs: number;
  },
): Promise<PistonResponse> {
  const res = await fetch(`${pistonUrl}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(body.runTimeoutMs + EXECUTOR_LIMITS.compileTimeoutMs + 15_000),
    body: JSON.stringify({
      language: body.language,
      version: '*',
      files: body.files,
      stdin: body.stdin,
      compile_timeout: EXECUTOR_LIMITS.compileTimeoutMs,
      run_timeout: body.runTimeoutMs,
      compile_memory_limit: EXECUTOR_LIMITS.memoryBytes,
      run_memory_limit: EXECUTOR_LIMITS.memoryBytes,
    }),
  }).catch((err: unknown) => {
    throw new ExecutorUnavailableError(
      `Piston unreachable: ${err instanceof Error ? err.message : String(err)}`,
    );
  });
  if (!res.ok) {
    throw new ExecutorUnavailableError(
      `Piston error (${res.status}): ${(await res.text()).slice(0, 300)}`,
    );
  }
  return (await res.json()) as PistonResponse;
}

function truncate(s: string): string {
  return s.length > EXECUTOR_LIMITS.maxOutputBytes ? s.slice(0, EXECUTOR_LIMITS.maxOutputBytes) : s;
}

const limitAll = (n: number): RunResult[] =>
  Array.from({ length: n }, () => ({
    stdout: '',
    stderr: 'limit exceeded',
    exitCode: null,
    compileError: false,
    limitExceeded: true,
  }));

async function runHarness(
  pistonUrl: string,
  language: 'python' | 'javascript',
  code: string,
  stdins: string[],
): Promise<RunResult[]> {
  const ext = language === 'python' ? 'py' : 'js';
  const stage = await pistonExecute(pistonUrl, {
    language: PISTON_LANG[language],
    files: [
      { name: `main.${ext}`, content: harnessSource(`run.${ext}`) },
      { name: `solution.${ext}`, content: code },
    ],
    stdin: JSON.stringify({
      stdins,
      timeoutMs: EXECUTOR_LIMITS.runTimeoutMs,
      maxOutputBytes: EXECUTOR_LIMITS.maxOutputBytes,
      memoryBytes: EXECUTOR_LIMITS.memoryBytes,
      maxLimitHits: MAX_LIMIT_HITS,
    }),
    runTimeoutMs: Math.min(
      stdins.length * EXECUTOR_LIMITS.runTimeoutMs + HARNESS_SLACK_MS,
      EXECUTOR_LIMITS.runTimeoutMs * EXECUTOR_LIMITS.maxTests + HARNESS_SLACK_MS,
    ),
  });

  // The sandbox killed the harness itself: report every test as over the limit.
  if (hitLimit(stage.run)) return limitAll(stdins.length);

  const parsed = z.array(runResultSchema).safeParse(safeJson(stage.run.stdout));
  if (stage.run.code !== 0 || !parsed.success || parsed.data.length !== stdins.length) {
    throw new ExecutorUnavailableError(
      `Harness failed (exit ${stage.run.code}): ${stage.run.stderr.slice(0, 200)}`,
    );
  }
  return parsed.data.map((r) => ({ ...r, stdout: truncate(r.stdout), stderr: truncate(r.stderr) }));
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

async function runCompiled(
  pistonUrl: string,
  language: 'java' | 'cpp',
  code: string,
  stdins: string[],
): Promise<RunResult[]> {
  const runOne = async (stdin: string): Promise<RunResult> => {
    const data = await pistonExecute(pistonUrl, {
      language: PISTON_LANG[language],
      files: [{ content: code }],
      stdin,
      runTimeoutMs: EXECUTOR_LIMITS.runTimeoutMs,
    });
    if (data.compile && data.compile.code !== 0) {
      return {
        stdout: '',
        stderr: truncate(data.compile.stderr || data.compile.stdout),
        exitCode: data.compile.code,
        compileError: true,
        limitExceeded: hitLimit(data.compile),
      };
    }
    return {
      stdout: truncate(data.run.stdout),
      stderr: truncate(data.run.stderr),
      exitCode: data.run.code,
      compileError: false,
      limitExceeded: hitLimit(data.run),
    };
  };

  const results: RunResult[] = new Array(stdins.length);
  results[0] = await runOne(stdins[0]);
  if (results[0].compileError) {
    for (let i = 1; i < stdins.length; i++) results[i] = { ...results[0] };
    return results;
  }
  let next = 1;
  let limitHits = results[0].limitExceeded ? 1 : 0;
  const worker = async () => {
    while (next < stdins.length) {
      const i = next++;
      if (limitHits >= MAX_LIMIT_HITS) {
        results[i] = limitAll(1)[0];
        continue;
      }
      results[i] = await runOne(stdins[i]);
      if (results[i].limitExceeded) limitHits++;
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(COMPILED_CONCURRENCY, stdins.length - 1) }, worker),
  );
  return results;
}

export function pistonBackend(pistonUrl: string): Backend {
  return async ({ language, code, stdins }) =>
    language === 'python' || language === 'javascript'
      ? runHarness(pistonUrl, language, code, stdins)
      : runCompiled(pistonUrl, language, code, stdins);
}
