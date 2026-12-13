// =====================================================================
// protocol.ts — the wire contract between the app and the executor
// service (executor/). Shared by both sides, so it imports nothing
// server-only.
//
//   POST {EXECUTOR_URL}/v1/execute
//   Authorization: Bearer {EXECUTOR_SECRET}
//   body:     { language, code, stdins }
//   response: { results: RunResult[] }   (same order and length as stdins)
// =====================================================================

import { z } from 'zod';

/** The four v1 languages (TASKS.md D6). */
export const EXECUTOR_LANGUAGES = ['python', 'javascript', 'java', 'cpp'] as const;
export type ExecutorLanguage = (typeof EXECUTOR_LANGUAGES)[number];

export const EXECUTOR_LIMITS = {
  maxCodeBytes: 64 * 1024,
  maxStdinBytes: 1024 * 1024,
  maxTests: 100,
  /** Total stdin across all tests in one request. */
  maxTotalStdinBytes: 4 * 1024 * 1024,
  /** Per-test stdout is cut at this size. */
  maxOutputBytes: 64 * 1024,
  /** Per-test wall time. */
  runTimeoutMs: 3_000,
  compileTimeoutMs: 10_000,
  memoryBytes: 256 * 1024 * 1024,
} as const;

export const executeRequestSchema = z.object({
  language: z.enum(EXECUTOR_LANGUAGES),
  code: z.string().min(1).max(EXECUTOR_LIMITS.maxCodeBytes),
  stdins: z
    .array(z.string().max(EXECUTOR_LIMITS.maxStdinBytes))
    .min(1)
    .max(EXECUTOR_LIMITS.maxTests),
});
export type ExecuteRequest = z.infer<typeof executeRequestSchema>;

export const runResultSchema = z.object({
  stdout: z.string(),
  stderr: z.string(),
  exitCode: z.number().nullable(),
  compileError: z.boolean(),
  limitExceeded: z.boolean(),
});

export const executeResponseSchema = z.object({ results: z.array(runResultSchema) });
export type ExecuteResponse = z.infer<typeof executeResponseSchema>;
