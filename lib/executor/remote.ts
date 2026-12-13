// =====================================================================
// remote.ts — client for our own executor service (executor/).
//
// Gives the app the same RunFn / judge contract as the Piston-direct path,
// but sends all of a submission's tests in ONE request. Chosen by env:
// EXECUTOR_URL + EXECUTOR_SECRET set → this path; otherwise Piston direct.
// =====================================================================

import {
  EXECUTOR_LANGUAGES,
  executeResponseSchema,
  type ExecuteRequest,
  type ExecutorLanguage,
} from './protocol';
import { ExecutorUnavailableError } from './errors';
import type { RunAllFn, RunFn, RunResult } from './judge';

export function isRemoteExecutorConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.EXECUTOR_URL?.trim() && env.EXECUTOR_SECRET?.trim());
}

export function isExecutorLanguage(language: string): language is ExecutorLanguage {
  return (EXECUTOR_LANGUAGES as readonly string[]).includes(language);
}

// Queue wait plus compile plus up to 100 tests, with room to spare.
const REQUEST_TIMEOUT_MS = 60_000;

export function remoteRunAll(
  language: string,
  code: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchFn: typeof fetch = fetch,
): RunAllFn {
  return async (stdins) => {
    const base = env.EXECUTOR_URL?.trim().replace(/\/+$/, '');
    const secret = env.EXECUTOR_SECRET?.trim();
    if (!base || !secret) {
      throw new ExecutorUnavailableError('EXECUTOR_URL and EXECUTOR_SECRET are not set.');
    }
    if (!isExecutorLanguage(language)) throw new Error(`Unsupported language: ${language}`);

    const body: ExecuteRequest = { language, code, stdins };
    const res = await fetchFn(`${base}/v1/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch((err: unknown) => {
      throw new ExecutorUnavailableError(
        `Executor unreachable: ${err instanceof Error ? err.message : String(err)}`,
      );
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      // 4xx other than 429 means our request was wrong; still not the user's fault.
      throw new ExecutorUnavailableError(`Executor error (${res.status}): ${text.slice(0, 300)}`);
    }

    const parsed = executeResponseSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success || parsed.data.results.length !== stdins.length) {
      throw new ExecutorUnavailableError('Executor returned an unexpected response.');
    }
    return parsed.data.results;
  };
}

/** Single-run RunFn on top of the batch call. */
export function remoteRunner(
  language: string,
  code: string,
  env?: NodeJS.ProcessEnv,
  fetchFn?: typeof fetch,
): RunFn {
  const runAll = remoteRunAll(language, code, env, fetchFn);
  return async (stdin): Promise<RunResult> => (await runAll([stdin]))[0];
}
