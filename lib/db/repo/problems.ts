// The problem bank (shared, not user-owned) and each user's problem history.
// Reads leave out the 512-float embedding unless a query needs it.

import {
  and,
  asc,
  arrayContains,
  arrayOverlaps,
  cosineDistance,
  count,
  desc,
  eq,
  isNotNull,
  notInArray,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getDb } from '../client';
import { problems, userProblemHistory, type Problem, type ProblemDifficulty } from '../schema';
import { isUuid } from './ids';

export type ProblemSummary = Omit<Problem, 'embedding'>;

// Every column except the embedding.
const summaryColumns = {
  id: problems.id,
  title: problems.title,
  description: problems.description,
  difficulty: problems.difficulty,
  tags: problems.tags,
  roles: problems.roles,
  test_cases: problems.test_cases,
  source: problems.source,
  source_url: problems.source_url,
  source_id: problems.source_id,
  license: problems.license,
  original: problems.original,
  solution_code: problems.solution_code,
  language: problems.language,
  created_at: problems.created_at,
};

export type ProblemFilter = {
  source?: string;
  difficulty?: ProblemDifficulty;
  /** Matches problems having ANY of these tags. */
  tags?: string[];
  limit?: number;
  offset?: number;
};

function filterWhere(f: ProblemFilter): SQL | undefined {
  return and(
    f.source ? eq(problems.source, f.source) : undefined,
    f.difficulty ? eq(problems.difficulty, f.difficulty) : undefined,
    f.tags && f.tags.length > 0 ? arrayOverlaps(problems.tags, f.tags) : undefined,
  );
}

export async function getProblem(id: string): Promise<ProblemSummary | null> {
  if (!isUuid(id)) return null;
  const [row] = await getDb()
    .select(summaryColumns)
    .from(problems)
    .where(eq(problems.id, id))
    .limit(1);
  return row ?? null;
}

export type ProblemForGrading = Pick<
  Problem,
  'id' | 'title' | 'description' | 'difficulty' | 'tags' | 'test_cases'
>;

/**
 * What the coding routes (execute, evaluate, hint, followup) need, loaded
 * from the bank so the client can't change the problem it is graded on.
 * Includes hidden tests: callers must not return test_cases as they are.
 */
export async function getProblemForGrading(id: string): Promise<ProblemForGrading | null> {
  if (!isUuid(id)) return null;
  const [row] = await getDb()
    .select({
      id: problems.id,
      title: problems.title,
      description: problems.description,
      difficulty: problems.difficulty,
      tags: problems.tags,
      test_cases: problems.test_cases,
    })
    .from(problems)
    .where(eq(problems.id, id))
    .limit(1);
  return row ?? null;
}

/** Problems matching the filter, newest first. */
export async function listProblems(filter: ProblemFilter = {}): Promise<ProblemSummary[]> {
  return getDb()
    .select(summaryColumns)
    .from(problems)
    .where(filterWhere(filter))
    .orderBy(desc(problems.created_at))
    .limit(filter.limit ?? 20)
    .offset(filter.offset ?? 0);
}

export async function countProblems(source?: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(problems)
    .where(source ? eq(problems.source, source) : undefined);
  return row?.n ?? 0;
}

/** created_at of the newest problem from `source`, or null if there are none. */
export async function latestProblemCreatedAt(source: string): Promise<Date | null> {
  const [row] = await getDb()
    .select({ created_at: problems.created_at })
    .from(problems)
    .where(eq(problems.source, source))
    .orderBy(desc(problems.created_at))
    .limit(1);
  return row?.created_at ?? null;
}

export type MatchProblemsOptions = {
  embedding: number[];
  role?: string;
  difficulty?: ProblemDifficulty;
  /** Matches problems having ANY of these tags. */
  tags?: string[];
  excludeIds?: string[];
  count?: number;
};

export type ProblemMatch = Pick<
  Problem,
  'id' | 'title' | 'description' | 'difficulty' | 'tags' | 'roles' | 'test_cases'
> & { similarity: number };

/**
 * Nearest problems by cosine similarity (HNSW index), with optional role,
 * difficulty and tag filters, skipping excludeIds. Replaces the old
 * match_problems() SQL function.
 */
export async function matchProblems(options: MatchProblemsOptions): Promise<ProblemMatch[]> {
  const { embedding, role, difficulty, tags, count: limit = 1 } = options;
  const excludeIds = (options.excludeIds ?? []).filter(isUuid);
  const distance = cosineDistance(problems.embedding, embedding);

  return getDb()
    .select({
      id: problems.id,
      title: problems.title,
      description: problems.description,
      difficulty: problems.difficulty,
      tags: problems.tags,
      roles: problems.roles,
      test_cases: problems.test_cases,
      similarity: sql<number>`1 - (${distance})`.mapWith(Number),
    })
    .from(problems)
    .where(
      and(
        isNotNull(problems.embedding),
        role ? arrayContains(problems.roles, [role]) : undefined,
        difficulty ? eq(problems.difficulty, difficulty) : undefined,
        tags && tags.length > 0 ? arrayOverlaps(problems.tags, tags) : undefined,
        excludeIds.length > 0 ? notInArray(problems.id, excludeIds) : undefined,
      ),
    )
    .orderBy(distance)
    .limit(limit);
}

// ─── user_problem_history ───────────────────────────────────────────────

/** Problem ids the user has been shown, least recently shown first. */
export async function getSeenProblemIds(userId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ problem_id: userProblemHistory.problem_id })
    .from(userProblemHistory)
    .where(eq(userProblemHistory.user_id, userId))
    .orderBy(asc(userProblemHistory.attempted_at));
  return rows.map((r) => r.problem_id);
}

/** Marks problems as shown to the user. A problem shown again moves to the back of the reuse order. */
export async function recordProblemsShown(userId: string, problemIds: string[]): Promise<void> {
  const ids = [...new Set(problemIds.filter(isUuid))];
  if (ids.length === 0) return;
  await getDb()
    .insert(userProblemHistory)
    .values(ids.map((problem_id) => ({ user_id: userId, problem_id })))
    .onConflictDoUpdate({
      target: [userProblemHistory.user_id, userProblemHistory.problem_id],
      set: { attempted_at: sql`now()` },
    });
}

/** Records an attempt. score null = attempted but not graded. */
export async function recordProblemAttempt(
  userId: string,
  problemId: string,
  score: number | null,
): Promise<void> {
  if (!isUuid(problemId)) return;
  const values = { completed: score !== null, score, attempted_at: new Date() };
  await getDb()
    .insert(userProblemHistory)
    .values({ user_id: userId, problem_id: problemId, ...values })
    .onConflictDoUpdate({
      target: [userProblemHistory.user_id, userProblemHistory.problem_id],
      set: values,
    });
}
