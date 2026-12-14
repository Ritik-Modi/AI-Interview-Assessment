// =====================================================================
// problems-cache.ts — reads the cached problem bank for the API routes.
//
// The seed scripts fill the `problems` table; the routes read it here
// instead of hitting upstream APIs (Codeforces, LeetCode) per request.
// Data access is in lib/db/repo/problems.ts.
// =====================================================================

import 'server-only';
import {
  countProblems,
  latestProblemCreatedAt,
  listProblems,
  type ProblemSummary,
} from '@/lib/db/repo/problems';
import { examplesFor } from '@/lib/coding/tests';
import type { CodingProblem, ProblemDifficulty } from '@/lib/types/problem';

interface ProblemsQueryOptions {
  source?: string;
  difficulty?: ProblemDifficulty;
  tags?: string[];
  limit?: number;
  offset?: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/** True if the newest row for `source` is less than 24 h old. */
export async function isCacheFresh(source: string): Promise<boolean> {
  const newest = await latestProblemCreatedAt(source);
  return newest !== null && Date.now() - newest.getTime() < CACHE_TTL_MS;
}

/** Total number of cached problems for a source. */
export async function getCachedCount(source: string): Promise<number> {
  return countProblems(source);
}

/** The client-safe view of a stored problem: visible tests become examples; hidden tests and the solution stay on the server. */
export function toCodingProblem(row: ProblemSummary): CodingProblem {
  return {
    id: row.id,
    source: (row.source ?? 'custom') as CodingProblem['source'],
    title: row.title,
    difficulty: row.difficulty,
    tags: row.tags,
    description: row.description,
    url: row.source_url ?? '',
    examples: examplesFor(row.test_cases),
  };
}

/** Cached problems matching the filters, newest first. */
export async function getCachedProblems(
  options: ProblemsQueryOptions = {},
): Promise<CodingProblem[]> {
  const rows = await listProblems(options);
  return rows.map(toCodingProblem);
}
