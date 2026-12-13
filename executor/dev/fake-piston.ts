// =====================================================================
// fake-piston.ts — a stand-in for Piston's POST /execute, for tests and
// local smoke runs. It runs python and javascript with the local
// interpreters in a temp dir.
//
// NOT A SANDBOX. No isolation, no network block, no memory cap. Never expose
// it on a network and never run untrusted code through it. The real security
// checks (`pnpm executor:security`) must run against the VM.
//
//   pnpm tsx executor/dev/fake-piston.ts   → http://127.0.0.1:2000/api/v2
// =====================================================================

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type Body = {
  language: string;
  files: { name?: string; content: string }[];
  stdin: string;
  run_timeout: number;
};

const RUNNERS: Record<string, { cmd: string; main: string }> = {
  python: { cmd: 'python3', main: 'main.py' },
  javascript: { cmd: process.execPath, main: 'main.js' },
};

async function execute(body: Body) {
  const runner = RUNNERS[body.language];
  if (!runner) throw new Error(`fake piston: no runner for ${body.language}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fakepiston-'));
  try {
    body.files.forEach((f, i) =>
      fs.writeFileSync(path.join(dir, f.name ?? (i === 0 ? runner.main : `file${i}`)), f.content),
    );
    return await new Promise<{ run: object }>((resolve) => {
      const child = spawn(runner.cmd, [runner.main], { cwd: dir });
      let stdout = '';
      let stderr = '';
      let status: string | null = null;
      const timer = setTimeout(() => {
        status = 'TO';
        child.kill('SIGKILL');
      }, body.run_timeout);
      child.stdout.on('data', (d) => (stdout += d));
      child.stderr.on('data', (d) => (stderr += d));
      child.stdin.on('error', () => {});
      child.stdin.end(body.stdin);
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        resolve({ run: { stdout, stderr, code, signal, status } });
      });
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function startFakePiston(port = 0): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/api/v2/execute') {
      res.writeHead(404).end();
      return;
    }
    let raw = '';
    for await (const c of req) raw += c;
    try {
      const out = await execute(JSON.parse(raw) as Body);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(out));
    } catch (err) {
      res.writeHead(400).end(String(err));
    }
  });
  return new Promise((resolve) =>
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${addr.port}/api/v2`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    }),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startFakePiston(2000).then((s) => console.log(`fake piston (NOT a sandbox) at ${s.url}`));
}
