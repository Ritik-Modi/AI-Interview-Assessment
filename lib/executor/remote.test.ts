import { describe, expect, it, vi } from 'vitest';
import { ExecutorUnavailableError } from './errors';
import { judgeBatch, type RunResult } from './judge';
import { isRemoteExecutorConfigured, remoteRunAll, remoteRunner } from './remote';

const env = {
  EXECUTOR_URL: 'https://exec.example.com/',
  EXECUTOR_SECRET: 'secret',
} as unknown as NodeJS.ProcessEnv;
const ok = (stdout: string): RunResult => ({
  stdout,
  stderr: '',
  exitCode: 0,
  compileError: false,
  limitExceeded: false,
});
const reply = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('remote executor client', () => {
  it('is configured only when both env vars are set', () => {
    expect(isRemoteExecutorConfigured(env)).toBe(true);
    expect(isRemoteExecutorConfigured({ EXECUTOR_URL: 'x' } as unknown as NodeJS.ProcessEnv)).toBe(
      false,
    );
    expect(isRemoteExecutorConfigured({} as unknown as NodeJS.ProcessEnv)).toBe(false);
  });

  it('sends all stdins in one authenticated request', async () => {
    const fetchFn = reply({ results: [ok('1'), ok('2')] });
    const out = await remoteRunAll('python', 'print(1)', env, fetchFn)(['a', 'b']);
    expect(out.map((r) => r.stdout)).toEqual(['1', '2']);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetchFn).mock.calls[0];
    expect(url).toBe('https://exec.example.com/v1/execute');
    expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer secret');
    expect(JSON.parse(init!.body as string)).toEqual({
      language: 'python',
      code: 'print(1)',
      stdins: ['a', 'b'],
    });
  });

  it('maps errors and malformed replies to ExecutorUnavailableError', async () => {
    await expect(
      remoteRunAll('python', 'x', env, reply({ error: 'x' }, 503))(['a']),
    ).rejects.toBeInstanceOf(ExecutorUnavailableError);
    await expect(
      remoteRunAll('python', 'x', env, reply({ results: [] }))(['a']),
    ).rejects.toBeInstanceOf(ExecutorUnavailableError);
    const down = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch;
    await expect(remoteRunAll('python', 'x', env, down)(['a'])).rejects.toBeInstanceOf(
      ExecutorUnavailableError,
    );
  });

  it('remoteRunner satisfies RunFn', async () => {
    const run = remoteRunner('python', 'x', env, reply({ results: [ok('hi')] }));
    expect((await run('')).stdout).toBe('hi');
  });
});

describe('judgeBatch', () => {
  const tests = [
    { input: '1', expected_output: '1' },
    { input: '2', expected_output: '4' },
  ];
  it('judges results the same way judge() does', async () => {
    const r = await judgeBatch(async () => [ok('1\n'), ok('3')], tests);
    expect(r.testResults.map((t) => t.status)).toEqual(['passed', 'wrong_answer']);
    expect(r.testsPassed).toBe(1);
    expect(r.allPassed).toBe(false);
  });
  it('flags compile errors', async () => {
    const ce: RunResult = { ...ok(''), exitCode: 1, compileError: true, stderr: 'boom' };
    const r = await judgeBatch(async () => [ce, ce], tests);
    expect(r.compileError).toBe(true);
    expect(r.testResults.every((t) => t.status === 'compile_error')).toBe(true);
  });
  it('rejects a wrong-length reply', async () => {
    await expect(judgeBatch(async () => [ok('1')], tests)).rejects.toThrow(/results/);
  });
});
