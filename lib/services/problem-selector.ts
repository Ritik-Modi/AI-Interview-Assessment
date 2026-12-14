import 'server-only';
import { getRecentWeakTags } from '@/lib/db/repo/interviews';
import {
  getSeenProblemIds,
  recordProblemAttempt as recordAttempt,
  recordProblemsShown,
} from '@/lib/db/repo/problems';
import { getCachedProblems } from '@/lib/services/problems-cache';
import { searchProblemsBySimilarity } from '@/lib/services/embeddings';
import type { CodingProblem, ProblemDifficulty } from '@/lib/types/problem';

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

  // Merge semantic results with keyword fallback
  const seenAndSemantic = new Set<string>([...seenIds, ...semanticResults.map((p) => p.id)]);
  const remaining = count - semanticResults.length;

  let candidates = await getCachedProblems({
    difficulty,
    tags: topics,
    limit: remaining * 5,
  });

  candidates = candidates.filter((p) => !seenAndSemantic.has(p.id));

  if (candidates.length < remaining) {
    const fallback = await getCachedProblems({
      difficulty,
      limit: remaining * 5,
      offset: Math.floor(Math.random() * 50),
    });
    candidates.push(
      ...fallback.filter(
        (p) => !seenAndSemantic.has(p.id) && !candidates.some((c) => c.id === p.id),
      ),
    );
  }

  const shuffled = candidates.sort(() => Math.random() - 0.5);
  const selected = [...semanticResults, ...shuffled.slice(0, remaining)];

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
