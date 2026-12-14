// =====================================================================
// tests.ts — visible and hidden test cases, and what the client may see.
//
// A stored test case is visible only when `hidden === false`. A missing
// flag counts as hidden (fail closed), so a problem imported without
// flags leaks nothing. Visible tests are the examples shown on the page
// and the tests "Run" checks. Hidden tests run only on "Submit", and the
// client learns only whether each one passed.
// =====================================================================

import type { JudgeResult, TestResult } from '@/lib/executor/judge';

export type StoredTestCase = { input: string; expected_output: string; hidden?: boolean };

export function isHidden(tc: StoredTestCase): boolean {
  return tc.hidden !== false;
}

export function visibleTests<T extends StoredTestCase>(cases: T[]): T[] {
  return cases.filter((tc) => !isHidden(tc));
}

/** Examples for the problem page: visible tests only. */
export function examplesFor(cases: StoredTestCase[]): { input: string; output: string }[] {
  return visibleTests(cases).map((tc) => ({ input: tc.input, output: tc.expected_output }));
}

/**
 * Sets the flag on every case that has none: the first `visibleCount`
 * become visible, the rest hidden. Cases that already have a flag keep it.
 * Seed scripts use this; migration 0003 applies the same rule to old rows.
 */
export function withVisibility(
  cases: { input: string; expected_output: string; hidden?: boolean }[],
  visibleCount = 1,
): Required<StoredTestCase>[] {
  return cases.map((tc, i) => ({
    input: tc.input,
    expected_output: tc.expected_output,
    hidden: tc.hidden ?? i >= visibleCount,
  }));
}

export type PublicTestResult =
  | ({ hidden: false } & TestResult)
  | { hidden: true; passed: boolean; status: TestResult['status'] };

export type PublicJudgeResult = {
  allPassed: boolean;
  testsPassed: number;
  testsTotal: number;
  hiddenTotal: number;
  compileError: boolean;
  testResults: PublicTestResult[];
};

/**
 * The judge result with hidden tests reduced to pass/fail and status.
 * The combined stdout/stderr is dropped: user code can print its stdin, so
 * any output from a hidden run could reveal the hidden input.
 * `cases[i]` must be the test that produced `result.testResults[i]`.
 */
export function redactJudgeResult(result: JudgeResult, cases: StoredTestCase[]): PublicJudgeResult {
  if (result.testResults.length !== cases.length) {
    throw new Error(`Got ${result.testResults.length} results for ${cases.length} tests`);
  }
  const testResults: PublicTestResult[] = result.testResults.map((r, i) =>
    isHidden(cases[i])
      ? { hidden: true, passed: r.passed, status: r.status }
      : { hidden: false, ...r },
  );
  return {
    allPassed: result.allPassed,
    testsPassed: result.testsPassed,
    testsTotal: result.testsTotal,
    hiddenTotal: cases.filter(isHidden).length,
    compileError: result.compileError,
    testResults,
  };
}

/** Score 0-100 from the judge alone: the share of tests passed. Null with no tests. */
export function scoreFromJudge(
  result: Pick<JudgeResult, 'testsPassed' | 'testsTotal'>,
): number | null {
  if (result.testsTotal === 0) return null;
  return Math.round((100 * result.testsPassed) / result.testsTotal);
}

/** A one-line judge summary for the LLM. No inputs or outputs, so nothing hidden leaks into notes. */
export function judgeSummaryForModel(result: PublicJudgeResult | null): string {
  if (!result) return 'No automated tests exist for this problem.';
  if (result.compileError) return 'The code did not compile.';
  const failures = new Map<string, number>();
  for (const r of result.testResults) {
    if (!r.passed) failures.set(r.status, (failures.get(r.status) ?? 0) + 1);
  }
  const detail = [...failures].map(([status, n]) => `${n} ${status.replace('_', ' ')}`).join(', ');
  return `Passed ${result.testsPassed} of ${result.testsTotal} tests${detail ? ` (failed: ${detail})` : ''}.`;
}

/** The prompt-safe view of a stored problem for hint, followup and review prompts. */
export function toPromptProblem(p: {
  title: string;
  description: string;
  test_cases: StoredTestCase[];
}): { title: string; description: string; examples: { input: string; output: string }[] } {
  return { title: p.title, description: p.description, examples: examplesFor(p.test_cases) };
}

/** The response of POST /api/problems/evaluate. */
export type Evaluation = {
  /** 0-100 from the judge, or null when the problem has no tests. */
  score: number | null;
  judge: PublicJudgeResult | null;
  /** LLM quality notes, or null if the model call failed. */
  notes: {
    timeComplexity: string;
    spaceComplexity: string;
    codeQuality: string;
    suggestions: string[];
  } | null;
};
