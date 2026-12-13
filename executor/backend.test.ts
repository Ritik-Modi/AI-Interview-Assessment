import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pistonBackend, type Backend } from './backend';
import { startFakePiston } from './dev/fake-piston';

// These run the real harness files through a local fake Piston (no sandbox).
// They check harness behaviour: per-test results, timeouts, output caps.

let backend: Backend;
let close: () => Promise<void>;

beforeAll(async () => {
  const fake = await startFakePiston();
  close = fake.close;
  backend = pistonBackend(fake.url);
});
afterAll(() => close());

const py = (code: string, stdins: string[]) => backend({ language: 'python', code, stdins });
const js = (code: string, stdins: string[]) => backend({ language: 'javascript', code, stdins });

describe('python harness', () => {
  it('runs every input in one execution and returns them in order', async () => {
    const r = await py('print(int(input()) * 2)', ['1\n', '21\n', '5\n']);
    expect(r.map((x) => x.stdout.trim())).toEqual(['2', '42', '10']);
    expect(r.every((x) => x.exitCode === 0 && !x.limitExceeded && !x.compileError)).toBe(true);
  });

  it('reports a runtime error for one input without hiding the others', async () => {
    const r = await py('n = int(input())\nprint(10 // n)', ['2\n', '0\n', '5\n']);
    expect(r[0].stdout.trim()).toBe('5');
    expect(r[1].exitCode).not.toBe(0);
    expect(r[1].stderr).toContain('ZeroDivisionError');
    expect(r[2].stdout.trim()).toBe('2');
  });

  it('kills an infinite loop at the time limit and keeps going', async () => {
    const code = 'n = int(input())\nwhile n == 0:\n    pass\nprint(n)';
    const r = await py(code, ['0\n', '7\n']);
    expect(r[0].limitExceeded).toBe(true);
    expect(r[1].stdout.trim()).toBe('7');
  }, 20_000);

  it('caps huge output instead of returning it', async () => {
    const r = await py('import sys\nsys.stdout.write("x" * 50_000_000)', ['']);
    expect(r[0].stdout.length).toBeLessThanOrEqual(64 * 1024);
    expect(r[0].limitExceeded).toBe(true);
  }, 20_000);

  it('stops running tests after repeated limit hits', async () => {
    const r = await py('while True:\n    pass', ['', '', '', '', '']);
    expect(r.every((x) => x.limitExceeded)).toBe(true);
    expect(r.filter((x) => x.stderr.includes('skipped')).length).toBe(2);
  }, 30_000);
});

describe('javascript harness', () => {
  it('runs every input and returns them in order', async () => {
    const code = "const n = Number(require('fs').readFileSync(0, 'utf8')); console.log(n + 1);";
    const r = await js(code, ['1', '41']);
    expect(r.map((x) => x.stdout.trim())).toEqual(['2', '42']);
  });

  it('kills an infinite loop at the time limit', async () => {
    const r = await js('while (true) {}', ['']);
    expect(r[0].limitExceeded).toBe(true);
  }, 20_000);

  it('caps huge output', async () => {
    const r = await js("process.stdout.write('x'.repeat(50_000_000))", ['']);
    expect(r[0].limitExceeded).toBe(true);
    expect(r[0].stdout.length).toBeLessThanOrEqual(64 * 1024);
  }, 20_000);
});
