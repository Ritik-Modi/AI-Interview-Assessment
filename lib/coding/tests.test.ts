import { describe, expect, it } from 'vitest';
import { judge, type RunResult } from '@/lib/executor/judge';
import {
  examplesFor,
  isHidden,
  judgeSummaryForModel,
  redactJudgeResult,
  scoreFromJudge,
  toPromptProblem,
  visibleTests,
  withVisibility,
  type StoredTestCase,
} from './tests';

const ok = (stdout: string): RunResult => ({
  stdout,
  stderr: '',
  exitCode: 0,
  compileError: false,
  limitExceeded: false,
});

const CASES: StoredTestCase[] = [
  { input: '1 2', expected_output: '3', hidden: false },
  { input: 'SECRET_IN_1', expected_output: 'SECRET_OUT_1', hidden: true },
  { input: 'SECRET_IN_2', expected_output: 'SECRET_OUT_2' }, // no flag = hidden
];

describe('visibility', () => {
  it('treats a missing flag as hidden', () => {
    expect(CASES.map(isHidden)).toEqual([false, true, true]);
    expect(visibleTests(CASES)).toEqual([CASES[0]]);
    expect(examplesFor(CASES)).toEqual([{ input: '1 2', output: '3' }]);
  });

  it('withVisibility shows the first N unflagged cases and keeps existing flags', () => {
    const cases = [
      { input: 'a', expected_output: 'A' },
      { input: 'b', expected_output: 'B', hidden: false },
      { input: 'c', expected_output: 'C' },
    ];
    expect(withVisibility(cases).map((c) => c.hidden)).toEqual([false, false, true]);
    expect(withVisibility(cases, 0).map((c) => c.hidden)).toEqual([true, false, true]);
  });

  it('the prompt view has no hidden data', () => {
    const view = toPromptProblem({ title: 'T', description: 'D', test_cases: CASES });
    expect(JSON.stringify(view)).not.toContain('SECRET');
  });
});

describe('redactJudgeResult', () => {
  // The program echoes its stdin to stdout and stderr, the way an attacker
  // would try to read hidden inputs.
  const echo = async (stdin: string) => ({ ...ok(stdin), stderr: stdin });

  it('returns only pass/fail and status for hidden tests', async () => {
    const raw = await judge(echo, CASES);
    const pub = redactJudgeResult(raw, CASES);
    expect(JSON.stringify(pub)).not.toContain('SECRET');
    expect(pub).toMatchObject({ testsPassed: 0, testsTotal: 3, hiddenTotal: 2 });
    expect(pub.testResults[0]).toMatchObject({ hidden: false, input: '1 2', expected: '3' });
    expect(pub.testResults[1]).toEqual({ hidden: true, passed: false, status: 'wrong_answer' });
    expect(pub).not.toHaveProperty('stdout');
    expect(pub).not.toHaveProperty('stderr');
  });

  it('rejects mismatched lengths', async () => {
    const raw = await judge(echo, CASES.slice(0, 1));
    expect(() => redactJudgeResult(raw, CASES)).toThrow();
  });
});

describe('scoreFromJudge', () => {
  it('is the share of tests passed', () => {
    expect(scoreFromJudge({ testsPassed: 2, testsTotal: 3 })).toBe(67);
    expect(scoreFromJudge({ testsPassed: 3, testsTotal: 3 })).toBe(100);
    expect(scoreFromJudge({ testsPassed: 0, testsTotal: 4 })).toBe(0);
    expect(scoreFromJudge({ testsPassed: 0, testsTotal: 0 })).toBeNull();
  });
});

describe('judgeSummaryForModel', () => {
  it('summarises counts and statuses without test data', async () => {
    const raw = await judge(async (s) => ok(s === '1 2' ? '3' : 'x'), CASES);
    const text = judgeSummaryForModel(redactJudgeResult(raw, CASES));
    expect(text).toBe('Passed 1 of 3 tests (failed: 2 wrong answer).');
    expect(judgeSummaryForModel(null)).toMatch(/No automated tests/);
  });
});
