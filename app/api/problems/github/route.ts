// =====================================================================
// GET /api/problems/github
//
// Query params:
//   difficulty — "easy" | "medium" | "hard"
//   tags       — comma-separated tags (e.g. "arrays,dynamic programming")
//   language   — filter by language (e.g. "python")
//   count      — max results (default 20, max 100)
//   offset     — pagination offset (default 0)
//
// Returns: { problems: CodingProblem[], count: number }
// =====================================================================

import { getCachedProblems, getCachedCount } from '@/lib/services/problems-cache';
import type { ProblemDifficulty } from '@/lib/types/problem';

export const runtime = 'nodejs';

const VALID_DIFFICULTIES = new Set<string>(['easy', 'medium', 'hard']);

export async function GET(request: Request): Promise<Response> {
  try {
    const { searchParams } = new URL(request.url);

    const difficultyParam = searchParams.get('difficulty');
    if (difficultyParam && !VALID_DIFFICULTIES.has(difficultyParam)) {
      return Response.json(
        { error: 'Invalid difficulty. Must be one of: easy, medium, hard' },
        { status: 400 },
      );
    }
    const difficulty = difficultyParam as ProblemDifficulty | undefined;

    const tagsParam = searchParams.get('tags');
    const tags = tagsParam
      ? tagsParam.split(',').map((t) => t.trim()).filter(Boolean)
      : undefined;

    const countParam = searchParams.get('count');
    let limit = 20;
    if (countParam) {
      const parsed = parseInt(countParam, 10);
      if (isNaN(parsed) || parsed < 1) {
        return Response.json(
          { error: 'count must be a positive integer' },
          { status: 400 },
        );
      }
      limit = Math.min(parsed, 100);
    }

    const offsetParam = searchParams.get('offset');
    const offset = offsetParam ? Math.max(0, parseInt(offsetParam, 10) || 0) : 0;

    const problems = await getCachedProblems({
      source: 'github',
      difficulty,
      tags,
      limit,
      offset,
    });

    const total = await getCachedCount('github');

    return Response.json({ problems, count: problems.length, total });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[/api/problems/github] Error:', message);
    return Response.json({ error: message }, { status: 502 });
  }
}
