import 'server-only';
import { getRecentWeakTags } from '@/lib/db/repo/interviews';
import {
  getSeenProblemIds,
  recordProblemAttempt as recordAttempt,
  recordProblemsShown,
} from '@/lib/db/repo/problems';
import { getCachedProblems } from '@/lib/services/problems-cache';
import { searchProblemsBySimilarity } from '@/lib/services/embeddings';
import { pickProblems } from '@/lib/coding/pick-problems';
import type { CodingProblem, ProblemDifficulty } from '@/lib/types/problem';

/** Most problems read per difficulty when filling a round. */
const POOL_LIMIT = 200;

interface SelectionOptions {
  userId: string;
  difficulty?: ProblemDifficulty;
  topics?: string[];
  count?: number;
}

export async function selectProblems(options: SelectionOptions): Promise<CodingProblem[]> {
  const { userId, difficulty, topics, count = 2 } = options;

  const [seenIds, weakTags] = await Promise.all([
    getSeenProblemIds(userId),
    getRecentWeakTags(userId),
  ]);

  const excludeIds = [...seenIds];

  // Build a semantic query from topics + weak areas
  const queryParts: string[] = [];
  if (topics && topics.length > 0) queryParts.push(topics.join(', '));
  if (weakTags.length > 0) queryParts.push(weakTags.join(', '));
  if (difficulty) queryParts.push(`${difficulty} difficulty`);
  if (queryParts.length === 0) queryParts.push('coding interview problem');

  const semanticQuery = queryParts.join(' — ');

  // Try semantic search first. If embeddings are unavailable (no key, API
  // down), fall back to the keyword search below, which still only returns
  // problems from our bank.
  const semanticResults = await searchProblemsBySimilarity({
    query: semanticQuery,
    difficulty,
    weakTags: weakTags.length > 0 ? weakTags : undefined,
    excludeIds,
    count,
  }).catch((err: unknown) => {
    console.error('[problem-selector] Semantic search failed:', (err as Error).message);
    return [];
  });

  if (semanticResults.length >= count) {
    await recordProblemsShown(
      userId,
      semanticResults.map((p) => p.id),
    );
    return semanticResults;
  }

  // Fill the rest from the bank: unseen problems on the requested topics, then unseen on any
  // topic, then (when the user has seen everything that matches) the least recently seen ones.
  // Pools hold up to POOL_LIMIT problems per difficulty, which covers the whole bank for now.
  const remaining = count - semanticResults.length;
  const [topicPool, anyPool] = await Promise.all([
    topics && topics.length > 0
      ? getCachedProblems({ difficulty, tags: topics, limit: POOL_LIMIT })
      : Promise.resolve([]),
    getCachedProblems({ difficulty, limit: POOL_LIMIT }),
  ]);
  const selected = [
    ...semanticResults,
    ...pickProblems({
      pools: [topicPool, anyPool],
      seenOldestFirst: seenIds,
      exclude: semanticResults.map((p) => p.id),
      count: remaining,
    }),
  ];

  if (selected.length > 0) {
    await recordProblemsShown(
      userId,
      selected.map((p) => p.id),
    );
  }

  return selected;
}

/** Records a graded attempt. Logs and swallows DB errors so grading still returns. */
export async function recordProblemAttempt(
  userId: string,
  problemId: string,
  score: number | null,
): Promise<void> {
  try {
    await recordAttempt(userId, problemId, score);
  } catch (err) {
    console.error('[problem-selector] Failed to record attempt:', (err as Error).message);
  }
}

export async function selectProblemsFromResume(
  userId: string,
  resumeSkills: string[],
  difficulty?: ProblemDifficulty,
  count?: number,
): Promise<CodingProblem[]> {
  const topics = resumeSkills.length > 0 ? resumeSkills.slice(0, 10) : undefined;
  return selectProblems({ userId, difficulty, topics, count });
}
