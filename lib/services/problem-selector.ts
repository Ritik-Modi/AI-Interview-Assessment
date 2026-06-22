import 'server-only';
import { supabaseAdmin } from '@/app/src/lib/supabase/admin';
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
    getUserWeakTags(userId),
  ]);

  const excludeIds = [...seenIds];

  // Build a semantic query from topics + weak areas
  const queryParts: string[] = [];
  if (topics && topics.length > 0) queryParts.push(topics.join(', '));
  if (weakTags.length > 0) queryParts.push(weakTags.join(', '));
  if (difficulty) queryParts.push(`${difficulty} difficulty`);
  if (queryParts.length === 0) queryParts.push('coding interview problem');

  const semanticQuery = queryParts.join(' — ');

  // Try semantic search first
  const semanticResults = await searchProblemsBySimilarity({
    query: semanticQuery,
    difficulty,
    weakTags: weakTags.length > 0 ? weakTags : undefined,
    excludeIds,
    count,
  });

  if (semanticResults.length >= count) {
    await recordProblemsShown(userId, semanticResults.map((p) => p.id));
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
    await recordProblemsShown(userId, selected.map((p) => p.id));
  }

  return selected;
}

async function getSeenProblemIds(userId: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin()
    .from('user_problem_history')
    .select('problem_id')
    .eq('user_id', userId);

  if (error) {
    console.error('[problem-selector] Failed to fetch history:', error.message);
    return [];
  }

  return data.map((row) => row.problem_id);
}

async function getUserWeakTags(userId: string): Promise<string[]> {
  const db = supabaseAdmin() as any;

  const { data: interviews, error: intErr } = await db
    .from('interviews')
    .select('id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(10);

  if (intErr || !interviews || interviews.length === 0) return [];

  const interviewIds = interviews.map((i: any) => i.id);

  const { data, error } = await db
    .from('feedback')
    .select('weak_tags')
    .in('interview_id', interviewIds)
    .order('created_at', { ascending: false })
    .limit(5);

  if (error) {
    console.error('[problem-selector] Failed to fetch weak tags:', error.message);
    return [];
  }

  const tagSet = new Set<string>();
  for (const row of data ?? []) {
    for (const tag of (row as any).weak_tags ?? []) {
      tagSet.add(tag);
    }
  }
  return [...tagSet];
}

async function recordProblemsShown(userId: string, problemIds: string[]): Promise<void> {
  const rows = problemIds.map((problemId) => ({
    user_id: userId,
    problem_id: problemId,
  }));

  const { error } = await supabaseAdmin()
    .from('user_problem_history')
    .upsert(rows, { onConflict: 'user_id,problem_id' });

  if (error) {
    console.error('[problem-selector] Failed to record history:', error.message);
  }
}

export async function recordProblemAttempt(
  userId: string,
  problemId: string,
  score: number | null,
): Promise<void> {
  const { error } = await supabaseAdmin()
    .from('user_problem_history')
    .upsert(
      {
        user_id: userId,
        problem_id: problemId,
        completed: score !== null,
        score,
        attempted_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,problem_id' },
    );

  if (error) {
    console.error('[problem-selector] Failed to record attempt:', error.message);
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
