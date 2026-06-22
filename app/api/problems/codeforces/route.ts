// =====================================================================
// GET /api/problems/codeforces
//
// Query params:
//   tags       — comma-separated CF tags (e.g. "dp,greedy")
//   difficulty — "easy" | "medium" | "hard" (maps to rating range)
//   count      — max number of problems to return (default 20, max 100)
//
// Returns: { problems: CodingProblem[], count: number }
// =====================================================================

import {
  fetchCodeforcesProblems,
  difficultyToRatingRange,
} from '@/lib/services/codeforces';
import type { ProblemDifficulty } from '@/lib/types/problem';

export const runtime = 'nodejs';

const VALID_DIFFICULTIES = new Set<string>(['easy', 'medium', 'hard']);

export async function GET(request: Request): Promise<Response> {
  try {
    const { searchParams } = new URL(request.url);

    // Parse tags
    const tagsParam = searchParams.get('tags');
    const tags = tagsParam
      ? tagsParam.split(',').map((t) => t.trim()).filter(Boolean)
      : undefined;

    // Parse difficulty
    const difficultyParam = searchParams.get('difficulty');
    let minRating: number | undefined;
    let maxRating: number | undefined;

    if (difficultyParam) {
      if (!VALID_DIFFICULTIES.has(difficultyParam)) {
        return Response.json(
          { error: 'Invalid difficulty. Must be one of: easy, medium, hard' },
          { status: 400 },
        );
      }
      const range = difficultyToRatingRange(difficultyParam as ProblemDifficulty);
      minRating = range.min;
      maxRating = range.max;
    }

    // Parse count
    const countParam = searchParams.get('count');
    let count = 20;
    if (countParam) {
      const parsed = parseInt(countParam, 10);
      if (isNaN(parsed) || parsed < 1) {
        return Response.json(
          { error: 'count must be a positive integer' },
          { status: 400 },
        );
      }
      count = Math.min(parsed, 100);
    }

    const problems = await fetchCodeforcesProblems({
      tags,
      minRating,
      maxRating,
      count,
    });

    return Response.json({ problems, count: problems.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[/api/problems/codeforces] Error:', message);
    return Response.json({ error: message }, { status: 502 });
  }
}
