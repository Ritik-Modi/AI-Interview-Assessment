// Runs one JavaScript program against many stdin inputs inside a single
// sandbox execution. Piston runs this file (main.js); the user's program is
// solution.js. Same protocol as run.py.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');

const cfg = JSON.parse(fs.readFileSync(0, 'utf8'));
const cap = cfg.maxOutputBytes;
const heapMb = Math.max(32, Math.floor(cfg.memoryBytes / (1024 * 1024)) - 56);

function runOne(stdin) {
  const r = spawnSync(process.execPath, [`--max-old-space-size=${heapMb}`, 'solution.js'], {
    input: stdin,
    timeout: cfg.timeoutMs,
    killSignal: 'SIGKILL',
    maxBuffer: cap,
    encoding: 'utf8',
  });
  const errCode = r.error && r.error.code;
  const timedOut = errCode === 'ETIMEDOUT';
  const tooMuch = errCode === 'ENOBUFS';
  const heap = /heap out of memory|ERR_WORKER_OUT_OF_MEMORY/.test(r.stderr || '');
  return {
    stdout: (r.stdout || '').slice(0, cap),
    stderr: (r.stderr || (r.error && !timedOut && !tooMuch ? String(r.error.message) : '')).slice(
      0,
      cap,
    ),
    exitCode: timedOut || tooMuch ? null : r.status,
    compileError: false,
    limitExceeded: timedOut || tooMuch || heap || r.signal === 'SIGKILL',
  };
}

const results = [];
let hits = 0;
for (const s of cfg.stdins) {
  if (hits >= cfg.maxLimitHits) {
    results.push({
      stdout: '',
      stderr: 'skipped after repeated limit hits',
      exitCode: null,
      compileError: false,
      limitExceeded: true,
    });
    continue;
  }
  const r = runOne(s);
  if (r.limitExceeded) hits++;
  results.push(r);
}
process.stdout.write(JSON.stringify(results));
