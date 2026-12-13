// =====================================================================
// judge.ts — run a stdin/stdout program against test cases.
//
// Backend-agnostic: it takes a `run` function, so tests can use a fake and
// production uses the Piston client (lib/executor/piston.ts).
//
// Tests run with bounded concurrency instead of one after another. A
// compile error stops the run after the first test, since every other
// test would fail the same way.
// `judgeBatch` is the other path: the remote executor (remote.ts) runs every
// test in one request and judge only compares the results.
// =====================================================================

export type TestCase = { input: string; expected_output: string };

export type RunResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  /** True when the failure happened at compile time. */
  compileError: boolean;
  /** Killed by the sandbox (time, memory or output limit). */
  limitExceeded: boolean;
};

export type RunFn = (stdin: string) => Promise<RunResult>;

/** Runs one program against many inputs in a single request. Same order out as in. */
export type RunAllFn = (stdins: string[]) => Promise<RunResult[]>;

export type TestResult = {
  input: string;
  expected: string;
  actual: string;
  passed: boolean;
  stderr: string;
  status: 'passed' | 'wrong_answer' | 'runtime_error' | 'limit_exceeded' | 'compile_error';
};

export type JudgeResult = {
  stdout: string;
  stderr: string;
  allPassed: boolean;
  testsPassed: number;
  testsTotal: number;
  compileError: boolean;
  testResults: TestResult[];
};

/**
 * Compare program output the way most judges do: ignore trailing
 * whitespace on each line and trailing blank lines, normalise CRLF.
 */
export function normalizeOutput(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n+$/, '');
}

function classify(run: RunResult, expected: string): TestResult['status'] {
  if (run.compileError) return 'compile_error';
  if (run.limitExceeded) return 'limit_exceeded';
  if (run.exitCode !== 0) return 'runtime_error';
  return normalizeOutput(run.stdout) === normalizeOutput(expected) ? 'passed' : 'wrong_answer';
}

function toResult(tc: TestCase, r: RunResult): TestResult {
  const status = classify(r, tc.expected_output);
  return {
    input: tc.input,
    expected: normalizeOutput(tc.expected_output),
    actual: normalizeOutput(r.stdout),
    passed: status === 'passed',
    stderr: r.stderr,
    status,
  };
}

export async function judge(
  run: RunFn,
  testCases: TestCase[],
  opts: { concurrency?: number } = {},
): Promise<JudgeResult> {
  const concurrency = Math.max(1, opts.concurrency ?? 4);
  const results: (TestResult | undefined)[] = new Array(testCases.length);
  const runs: (RunResult | undefined)[] = new Array(testCases.length);

  // Run the first test alone: if it is a compile error, skip the rest.
  if (testCases.length > 0) {
    const first = await run(testCases[0].input);
    runs[0] = first;
    results[0] = toResult(testCases[0], first);
    if (first.compileError) {
      for (let i = 1; i < testCases.length; i++) {
        results[i] = {
          input: testCases[i].input,
          expected: normalizeOutput(testCases[i].expected_output),
          actual: '',
          passed: false,
          stderr: '',
          status: 'compile_error',
        };
      }
      return summarize(results as TestResult[], runs, true);
    }
  }

  let next = 1;
  const worker = async () => {
    while (next < testCases.length) {
      const i = next++;
      const r = await run(testCases[i].input);
      runs[i] = r;
      results[i] = toResult(testCases[i], r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, testCases.length) }, worker));

  return summarize(results as TestResult[], runs, false);
}

function summarize(
  testResults: TestResult[],
  runs: (RunResult | undefined)[],
  compileError: boolean,
): JudgeResult {
  const testsPassed = testResults.filter((r) => r.passed).length;
  const done = runs.filter((r): r is RunResult => !!r);
  return {
    stdout: done.map((r) => r.stdout).join(''),
    stderr: done.map((r) => r.stderr).join(''),
    allPassed: testResults.length > 0 && testsPassed === testResults.length,
    testsPassed,
    testsTotal: testResults.length,
    compileError,
    testResults,
  };
}

/** Judge a batch run: `runs[i]` is the result for `testCases[i]`. */
export async function judgeBatch(runAll: RunAllFn, testCases: TestCase[]): Promise<JudgeResult> {
  if (testCases.length === 0) return summarize([], [], false);
  const runs = await runAll(testCases.map((t) => t.input));
  if (runs.length !== testCases.length) {
    throw new Error(`Executor returned ${runs.length} results for ${testCases.length} tests`);
  }
  return summarize(
    testCases.map((tc, i) => toResult(tc, runs[i])),
    runs,
    runs[0].compileError,
  );
}
