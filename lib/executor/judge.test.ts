import { describe, expect, it, vi } from 'vitest';
import { judge, normalizeOutput, type RunResult } from './judge';

const ok = (stdout: string): RunResult => ({
  stdout, stderr: '', exitCode: 0, compileError: false, limitExceeded: false,
});

describe('normalizeOutput', () => {
  it('ignores trailing spaces, trailing newlines and CRLF', () => {
    expect(normalizeOutput('1 2 \r\n3\n\n')).toBe('1 2\n3');
  });
  it('keeps leading whitespace and inner blank lines', () => {
    expect(normalizeOutput(' a\n\nb')).toBe(' a\n\nb');
  });
});

describe('judge', () => {
  const echoDouble = async (stdin: string) => ok(`${Number(stdin) * 2}\n`);

  it('passes when every output matches', async () => {
    const r = await judge(echoDouble, [
      { input: '1', expected_output: '2' },
      { input: '5', expected_output: '10\n' },
    ]);
    expect(r).toMatchObject({ allPassed: true, testsPassed: 2, testsTotal: 2, compileError: false });
  });

  it('marks wrong answers, runtime errors and limits', async () => {
    const run = async (stdin: string): Promise<RunResult> => {
      if (stdin === 'crash') return { ...ok(''), exitCode: 1, stderr: 'boom' };
      if (stdin === 'slow') return { ...ok(''), exitCode: null, limitExceeded: true };
      return ok('wrong');
    };
    const r = await judge(run, [
      { input: 'x', expected_output: 'right' },
      { input: 'crash', expected_output: '' },
      { input: 'slow', expected_output: '' },
    ]);
    expect(r.testResults.map((t) => t.status)).toEqual(['wrong_answer', 'runtime_error', 'limit_exceeded']);
    expect(r.allPassed).toBe(false);
  });

  it('stops after the first test on a compile error', async () => {
    const run = vi.fn(async (): Promise<RunResult> => ({
      stdout: '', stderr: 'syntax error', exitCode: 1, compileError: true, limitExceeded: false,
    }));
    const r = await judge(run, Array.from({ length: 5 }, () => ({ input: '', expected_output: '1' })));
    expect(run).toHaveBeenCalledTimes(1);
    expect(r.compileError).toBe(true);
    expect(r.testResults.every((t) => t.status === 'compile_error')).toBe(true);
  });

  it('keeps result order with parallel runs and respects the concurrency cap', async () => {
    let active = 0;
    let peak = 0;
    const run = async (stdin: string) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((res) => setTimeout(res, 20 - Number(stdin)));
      active--;
      return ok(stdin);
    };
    const tests = Array.from({ length: 10 }, (_, i) => ({ input: String(i), expected_output: String(i) }));
    const r = await judge(run, tests, { concurrency: 3 });
    expect(r.testResults.map((t) => t.actual)).toEqual(tests.map((t) => t.input));
    expect(r.allPassed).toBe(true);
    expect(peak).toBeLessThanOrEqual(3);
  });

  it('treats zero tests as not passed', async () => {
    const r = await judge(echoDouble, []);
    expect(r).toMatchObject({ allPassed: false, testsTotal: 0 });
  });
});
