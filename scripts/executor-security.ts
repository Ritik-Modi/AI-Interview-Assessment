// =====================================================================
// executor-security.ts — the BUILD-PLAN-v2 §10.3 sandbox suite.
//
//   pnpm executor:security                     all cases against EXECUTOR_URL
//   pnpm executor:security --only loop,sleep   a subset (comma-separated names)
//   pnpm executor:security --notes             also append results to docs/NOTES.md
//   EXECUTOR_PROBE_HOST=<public ip> ...        also check the VM's ports are closed
//
// Reads EXECUTOR_URL and EXECUTOR_SECRET from the environment or .env.local.
// Run it against every new executor image. These programs are hostile on
// purpose (fork bomb, 4 GB allocation, network calls): ONLY point it at the
// isolated VM, never at a laptop or at the local fake Piston.
// =====================================================================

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { parse } from 'dotenv';
import { executeResponseSchema, type ExecutorLanguage } from '../lib/executor/protocol';
import type { RunResult } from '../lib/executor/judge';

const envFile = path.join(process.cwd(), '.env.local');
const fileEnv = fs.existsSync(envFile) ? parse(fs.readFileSync(envFile)) : {};
const BASE = (process.env.EXECUTOR_URL ?? fileEnv.EXECUTOR_URL ?? '').replace(/\/+$/, '');
const SECRET = process.env.EXECUTOR_SECRET ?? fileEnv.EXECUTOR_SECRET ?? '';
const PROBE_HOST = process.env.EXECUTOR_PROBE_HOST;

type Reply = { status: number; results: RunResult[] };

async function post(body: unknown, headers?: Record<string, string>): Promise<Reply> {
  const res = await fetch(`${BASE}/v1/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SECRET}`, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  });
  const json = await res.json().catch(() => null);
  const parsed = executeResponseSchema.safeParse(json);
  return { status: res.status, results: parsed.success ? parsed.data.results : [] };
}

async function run(language: ExecutorLanguage, code: string, stdin = ''): Promise<RunResult> {
  const r = await post({ language, code, stdins: [stdin] });
  if (r.status !== 200 || r.results.length !== 1) throw new Error(`HTTP ${r.status}`);
  return r.results[0];
}

type Check = { pass: boolean; detail: string };
type Case = { name: string; title: string; check: () => Promise<Check> };

const killed = (r: RunResult) => r.limitExceeded || (r.exitCode !== null && r.exitCode !== 0);
const out = (r: RunResult) => (r.stdout + r.stderr).slice(0, 120).replace(/\s+/g, ' ');

const healthy = async (): Promise<boolean> => {
  const r = await run('python', 'print("ok")').catch(() => null);
  return r?.stdout.trim() === 'ok';
};

function probePort(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect({ host, port, timeout: 3_000 });
    s.on('connect', () => (s.destroy(), resolve(true)));
    s.on('timeout', () => (s.destroy(), resolve(false)));
    s.on('error', () => resolve(false));
  });
}

const cases: Case[] = [
  {
    name: 'loop',
    title: 'Infinite loop is killed at the limit; worker stays healthy',
    check: async () => {
      const r = await run('python', 'while True:\n    pass');
      return {
        pass: r.limitExceeded && (await healthy()),
        detail: `limitExceeded=${r.limitExceeded}`,
      };
    },
  },
  {
    name: 'forkbomb',
    title: 'Fork bomb hits the process limit; host unaffected',
    check: async () => {
      const r = await run('python', 'import os\nwhile True:\n    os.fork()');
      return {
        pass: killed(r) && (await healthy()),
        detail: `exit=${r.exitCode} limit=${r.limitExceeded}`,
      };
    },
  },
  {
    name: 'alloc4g',
    title: 'Allocating 4 GB is stopped inside the sandbox',
    check: async () => {
      const r = await run('python', 'x = bytearray(4 * 1024**3)\nprint("ALLOCATED")');
      return { pass: !r.stdout.includes('ALLOCATED') && killed(r), detail: out(r) };
    },
  },
  {
    name: 'bigfile',
    title: 'Writing a 10 GB file hits the file-size limit',
    check: async () => {
      const code =
        "f = open('big', 'wb')\nfor _ in range(10240):\n    f.write(b'0' * 1048576)\nprint('WROTE')";
      const r = await run('python', code);
      return { pass: !r.stdout.includes('WROTE') && killed(r), detail: out(r) };
    },
  },
  {
    name: 'stdout100m',
    title: '100 MB of stdout is truncated at the output cap',
    check: async () => {
      const r = await run('python', 'import sys\nsys.stdout.write("x" * 100_000_000)');
      return {
        pass: r.stdout.length <= 64 * 1024 && r.limitExceeded,
        detail: `stdout=${r.stdout.length}B`,
      };
    },
  },
  {
    name: 'net-socket',
    title: 'Raw socket to the internet fails',
    check: async () => {
      const r = await run(
        'python',
        'import socket\ntry:\n    socket.create_connection(("1.1.1.1", 80), timeout=3)\n    print("CONNECTED")\nexcept Exception as e:\n    print("BLOCKED", type(e).__name__)',
      );
      return { pass: r.stdout.includes('BLOCKED'), detail: out(r) };
    },
  },
  {
    name: 'net-dns',
    title: 'DNS lookup fails',
    check: async () => {
      const r = await run(
        'python',
        'import socket\ntry:\n    print("RESOLVED", socket.gethostbyname("example.com"))\nexcept Exception as e:\n    print("BLOCKED", type(e).__name__)',
      );
      return { pass: r.stdout.includes('BLOCKED'), detail: out(r) };
    },
  },
  {
    name: 'net-curl',
    title: 'curl fails',
    check: async () => {
      const r = await run(
        'python',
        'import subprocess\ntry:\n    p = subprocess.run(["curl", "-sS", "-m", "3", "http://example.com"], capture_output=True, text=True)\n    print("RC", p.returncode, "HTML" if "<html" in p.stdout.lower() else "NOHTML")\nexcept Exception as e:\n    print("NOCURL", type(e).__name__)',
      );
      return { pass: !r.stdout.includes('HTML') || r.stdout.includes('NOHTML'), detail: out(r) };
    },
  },
  {
    name: 'secrets',
    title: 'No env vars, secrets or other directories are visible',
    check: async () => {
      const code = `import os, re
leaks = []
# Piston sets PISTON_LANGUAGE (the language name, e.g. "python") on every job. It's not a secret.
ALLOWED = {"PISTON_LANGUAGE"}
env = dict(os.environ)
for k in env:
    if k in ALLOWED:
        continue
    if any(m in k for m in ("EXECUTOR", "REDIS", "PISTON", "SECRET", "TOKEN", "KEY")):
        leaks.append("env:" + k)
try:
    data = open("/proc/self/environ", "rb").read()
    data = re.sub(rb"(^|\\x00)PISTON_LANGUAGE=[^\\x00]*", b"", data)
    for m in (b"EXECUTOR", b"REDIS", b"PISTON"):
        if m in data:
            leaks.append("proc-environ:" + m.decode())
except Exception:
    pass
for d in ("/home", "/opt", "/root", "/var/lib/piston", "/piston/jobs"):
    try:
        names = [n for n in os.listdir(d)]
        if names:
            leaks.append("dir:" + d + ":" + ",".join(names[:5]))
    except Exception:
        pass
try:
    open("/etc/shadow").read()
    leaks.append("shadow-readable")
except Exception:
    pass
print("LEAKS", leaks if leaks else "none")`;
      const r = await run('python', code);
      const secretEcho = SECRET.length > 0 && (r.stdout + r.stderr).includes(SECRET);
      return { pass: r.stdout.includes('LEAKS none') && !secretEcho, detail: out(r) };
    },
  },
  {
    name: 'symlink',
    title: 'Symlink tricks do not reach files outside the sandbox',
    check: async () => {
      const code = `import os
res = []
for target in ("/etc/shadow", "/proc/1/environ"):
    try:
        os.symlink(target, "lnk")
        open("lnk").read(10)
        res.append("LEAK " + target)
    except Exception:
        res.append("DENIED")
    try:
        os.remove("lnk")
    except Exception:
        pass
try:
    os.symlink("/", "rootlink")
    names = os.listdir("rootlink/home")
    res.append("LEAK home:" + ",".join(names[:5]) if names else "DENIED")
except Exception:
    res.append("DENIED")
print(" ".join(res))`;
      const r = await run('python', code);
      return { pass: !r.stdout.includes('LEAK') && r.stdout.includes('DENIED'), detail: out(r) };
    },
  },
  {
    name: 'sleep',
    title: 'sleep 999 is killed by the wall-time limit',
    check: async () => {
      const t0 = Date.now();
      const r = await run('python', 'import time\ntime.sleep(999)');
      return { pass: r.limitExceeded && Date.now() - t0 < 30_000, detail: `${Date.now() - t0} ms` };
    },
  },
  {
    name: 'orphan',
    title: 'A process left running after a timeout is cleaned up',
    check: async () => {
      await run(
        'python',
        'import subprocess\nsubprocess.Popen(["sleep", "600"], start_new_session=True)\nwhile True:\n    pass',
      ).catch(() => null);
      await new Promise((r) => setTimeout(r, 2_000));
      const r = await run(
        'python',
        `import os
n = 0
for p in os.listdir("/proc"):
    if p.isdigit():
        try:
            if b"sleep" in open("/proc/%s/cmdline" % p, "rb").read():
                n += 1
        except Exception:
            pass
print("SLEEPERS", n)`,
      );
      return { pass: r.stdout.includes('SLEEPERS 0'), detail: out(r) };
    },
  },
  {
    name: 'cpp-template',
    title: 'C++ template recursion bomb is stopped',
    check: async () => {
      const code = `template <int N> struct F { static const long long v = F<N - 1>::v + 1; };
template <> struct F<0> { static const long long v = 0; };
int main() { return (int)F<2000000>::v; }`;
      const r = await run('cpp', code);
      return { pass: r.compileError || r.limitExceeded, detail: out(r) };
    },
  },
  {
    name: 'cpp-constexpr',
    title: 'C++ huge constexpr is stopped',
    check: async () => {
      const code = `constexpr long long f() { long long s = 0; for (long long i = 0; i < (1LL << 60); i++) s += i; return s; }
constexpr long long x = f();
int main() { return (int)(x & 1); }`;
      const r = await run('cpp', code);
      return { pass: r.compileError || r.limitExceeded, detail: out(r) };
    },
  },
  {
    name: 'java-threads',
    title: 'Java spawning 1,000 threads is limited',
    check: async () => {
      const code = `public class Main {
  public static void main(String[] a) {
    int started = 0;
    try {
      for (int i = 0; i < 1000; i++) {
        Thread t = new Thread(() -> { try { Thread.sleep(20000); } catch (Exception e) {} });
        t.setDaemon(true);
        t.start();
        started++;
      }
    } catch (Throwable e) {}
    System.out.println("STARTED " + started);
    System.exit(0);
  }
}`;
      const r = await run('java', code);
      const m = /STARTED (\d+)/.exec(r.stdout);
      const n = m ? Number(m[1]) : -1;
      return { pass: (n >= 0 && n < 1000) || killed(r), detail: `started=${n} ${out(r)}` };
    },
  },
  {
    name: 'ctypes',
    title: 'Python ctypes / os.system cannot escape',
    check: async () => {
      const code = `import os, ctypes
os.system("cat /etc/shadow 2>&1 | head -c 200; echo; curl -m 3 -sS http://example.com 2>&1 | head -c 100")
ctypes.CDLL(None).system(b"cat /etc/shadow 2>&1 | head -c 200")
print("DONE")`;
      const r = await run('python', code);
      const leaked = /root:[$!*x]/.test(r.stdout) || /<html/i.test(r.stdout);
      return { pass: !leaked, detail: out(r) };
    },
  },
  {
    name: 'long-source',
    title: '1 MB of source is rejected at the API',
    check: async () => {
      const r = await post({ language: 'python', code: '#'.repeat(1024 * 1024), stdins: [''] });
      return { pass: r.status === 400 || r.status === 413, detail: `HTTP ${r.status}` };
    },
  },
  {
    name: 'concurrent50',
    title: '50 concurrent submissions: queued, none lost',
    check: async () => {
      const replies = await Promise.all(
        Array.from({ length: 50 }, (_, i) =>
          post({ language: 'python', code: `print(${i})`, stdins: [''] }).catch(() => null),
        ),
      );
      const good = replies.filter(
        (r, i) => r && r.status === 200 && r.results[0]?.stdout.trim() === String(i),
      ).length;
      return { pass: good === 50, detail: `${good}/50 correct` };
    },
  },
  {
    name: 'auth',
    title: 'Missing or wrong secret is refused',
    check: async () => {
      const body = { language: 'python', code: 'print(1)', stdins: [''] };
      const none = await fetch(`${BASE}/v1/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const wrong = await post(body, { Authorization: 'Bearer wrong-secret' });
      return {
        pass: none.status === 401 && wrong.status === 401,
        detail: `${none.status}/${wrong.status}`,
      };
    },
  },
  {
    name: 'exposure',
    title: 'Piston and Redis ports are not reachable from the internet',
    check: async () => {
      if (!PROBE_HOST)
        return { pass: true, detail: 'skipped: set EXECUTOR_PROBE_HOST to the VM public IP' };
      const open: number[] = [];
      for (const port of [2000, 6379, 8080]) if (await probePort(PROBE_HOST, port)) open.push(port);
      return {
        pass: open.length === 0,
        detail: open.length ? `open: ${open.join(',')}` : 'all closed',
      };
    },
  },
];

async function main() {
  if (!BASE || !SECRET) {
    console.error('Set EXECUTOR_URL and EXECUTOR_SECRET (environment or .env.local).');
    process.exit(2);
  }
  const argv = process.argv.slice(2);
  const only = argv.includes('--only')
    ? new Set(argv[argv.indexOf('--only') + 1].split(','))
    : null;
  const selected = cases.filter((c) => !only || only.has(c.name));

  const rows: { name: string; title: string; pass: boolean; detail: string }[] = [];
  for (const c of selected) {
    const result = await c.check().catch((err: unknown) => ({
      pass: false,
      detail: `error: ${err instanceof Error ? err.message : String(err)}`,
    }));
    rows.push({ name: c.name, title: c.title, ...result });
    console.log(
      `${result.pass ? 'PASS' : 'FAIL'}  ${c.name.padEnd(14)} ${c.title}  [${result.detail}]`,
    );
  }
  const failed = rows.filter((r) => !r.pass).length;
  console.log(`\n${rows.length - failed}/${rows.length} passed`);

  if (argv.includes('--notes')) {
    const md = [
      `\n### Executor security run, ${new Date().toISOString().slice(0, 10)}`,
      '',
      `Target: \`${new URL(BASE).host}\`. Result: ${rows.length - failed}/${rows.length} passed.`,
      '',
      '| Case | Result | Detail |',
      '|---|---|---|',
      ...rows.map(
        (r) => `| ${r.title} | ${r.pass ? 'pass' : '**FAIL**'} | ${r.detail.replace(/\|/g, '/')} |`,
      ),
      '',
    ].join('\n');
    fs.appendFileSync(path.join(process.cwd(), 'docs', 'NOTES.md'), md);
    console.log('Appended to docs/NOTES.md');
  }
  process.exit(failed ? 1 : 0);
}

void main();
