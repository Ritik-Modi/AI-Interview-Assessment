// =====================================================================
// select.ts — pick the code-execution backend from env.
//
//   EXECUTOR_URL + EXECUTOR_SECRET set → our executor service (prod).
//   otherwise                          → Piston direct via PISTON_URL (dev).
// =====================================================================

import 'server-only';
import { judge, judgeBatch, type JudgeResult, type RunFn, type TestCase } from './judge';
import { LANGUAGES, pistonRunner } from './piston-client';
import {
  isExecutorLanguage,
  isRemoteExecutorConfigured,
  remoteRunAll,
  remoteRunner,
} from './remote';

export function isSupportedLanguage(language: string): boolean {
  return isRemoteExecutorConfigured() ? isExecutorLanguage(language) : language in LANGUAGES;
}

export function runnerFor(language: string, code: string): RunFn {
  return isRemoteExecutorConfigured() ? remoteRunner(language, code) : pistonRunner(language, code);
}

export function judgeFor(language: string, code: string, tests: TestCase[]): Promise<JudgeResult> {
  return isRemoteExecutorConfigured()
    ? judgeBatch(remoteRunAll(language, code), tests)
    : judge(pistonRunner(language, code), tests);
}
