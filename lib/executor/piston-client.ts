// =====================================================================
// piston-client.ts — client for a SELF-HOSTED Piston instance.
//
// The public API at emkc.org has been whitelist-only since 15 Feb 2026,
// so there is no default URL. Set PISTON_URL to your own instance, e.g.
// http://localhost:2000/api/v2 for Piston in Docker on your machine.
// No `server-only` import here so the executor service can reuse it; the app
// imports it through piston.ts. Run Piston on an isolated box with no outbound network (BUILD-PLAN-v2 §4.3).
// =====================================================================

import { ExecutorUnavailableError } from './errors';
import type { RunResult } from './judge';

export { ExecutorUnavailableError };

/** App language id → Piston language. Version "*" = newest installed. */
export const LANGUAGES: Record<string, { language: string; version: string }> = {
  python: { language: 'python', version: '*' },
  javascript: { language: 'javascript', version: '*' },
  typescript: { language: 'typescript', version: '*' },
  java: { language: 'java', version: '*' },
  cpp: { language: 'c++', version: '*' },
  c: { language: 'c', version: '*' },
  go: { language: 'go', version: '*' },
  rust: { language: 'rust', version: '*' },
  ruby: { language: 'ruby', version: '*' },
};

export const LIMITS = {
  compileTimeoutMs: 10_000,
  runTimeoutMs: 3_000,
  memoryBytes: 256 * 1024 * 1024,
  maxCodeBytes: 64 * 1024,
  maxStdinBytes: 1024 * 1024,
  requestTimeoutMs: 20_000,
};

type PistonStage = {
  stdout: string;
  stderr: string;
  code: number | null;
  signal: string | null;
  status?: string | null;
};

type PistonResponse = { run: PistonStage; compile?: PistonStage };

export function pistonUrl(): string {
  const url = process.env.PISTON_URL?.trim().replace(/\/+$/, '');
  if (!url || url.includes('emkc.org')) {
    throw new ExecutorUnavailableError(
      'Code execution is not configured. Set PISTON_URL to a self-hosted Piston instance.',
    );
  }
  return url;
}

// Piston status codes: TO timeout, SG signal, OL/EL stdout/stderr limit.
const LIMIT_STATUSES = new Set(['TO', 'OL', 'EL']);

function hitLimit(stage: PistonStage): boolean {
  return stage.signal === 'SIGKILL' || (stage.status != null && LIMIT_STATUSES.has(stage.status));
}

export function pistonRunner(language: string, code: string) {
  const lang = LANGUAGES[language];
  if (!lang) throw new Error(`Unsupported language: ${language}`);

  return async (stdin: string): Promise<RunResult> => {
    const url = `${pistonUrl()}/execute`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(LIMITS.requestTimeoutMs),
      body: JSON.stringify({
        language: lang.language,
        version: lang.version,
        files: [{ content: code }],
        stdin,
        compile_timeout: LIMITS.compileTimeoutMs,
        run_timeout: LIMITS.runTimeoutMs,
        compile_memory_limit: LIMITS.memoryBytes,
        run_memory_limit: LIMITS.memoryBytes,
      }),
    }).catch((err: unknown) => {
      // Network failure or request timeout: the runner is down, not the user's code.
      throw new ExecutorUnavailableError(
        `Piston unreachable: ${err instanceof Error ? err.message : String(err)}`,
      );
    });

    if (!res.ok) {
      const text = await res.text();
      throw new ExecutorUnavailableError(`Piston error (${res.status}): ${text.slice(0, 300)}`);
    }

    const data = (await res.json()) as PistonResponse;

    if (data.compile && data.compile.code !== 0) {
      return {
        stdout: '',
        stderr: data.compile.stderr || data.compile.stdout,
        exitCode: data.compile.code,
        compileError: true,
        limitExceeded: hitLimit(data.compile),
      };
    }

    return {
      stdout: data.run.stdout,
      stderr: data.run.stderr,
      exitCode: data.run.code,
      compileError: false,
      limitExceeded: hitLimit(data.run),
    };
  };
}
