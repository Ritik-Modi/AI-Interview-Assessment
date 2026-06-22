import {
  fetchLeetcodeProblems,
  fetchLeetcodeProblemDetail,
} from '@/lib/services/leetcode';
import type { ProblemDifficulty } from '@/lib/types/problem';

export const runtime = 'nodejs';

const VALID_DIFFICULTIES = new Set<string>(['easy', 'medium', 'hard']);

export async function GET(request: Request): Promise<Response> {
  try {
    const { searchParams } = new URL(request.url);

    const tagsParam = searchParams.get('tags');
    const tags = tagsParam
      ? tagsParam.split(',').map((t) => t.trim()).filter(Boolean)
      : undefined;

    const difficultyParam = searchParams.get('difficulty');
    if (difficultyParam && !VALID_DIFFICULTIES.has(difficultyParam)) {
      return Response.json(
        { error: 'Invalid difficulty. Must be one of: easy, medium, hard' },
        { status: 400 },
      );
    }
    const difficulty = difficultyParam as ProblemDifficulty | undefined;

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

    const skipParam = searchParams.get('skip');
    const skip = skipParam ? Math.max(0, parseInt(skipParam, 10) || 0) : 0;

    const slugParam = searchParams.get('titleSlug');
    if (slugParam) {
      const problem = await fetchLeetcodeProblemDetail(slugParam);
      return Response.json({ problem });
    }

    const problems = await fetchLeetcodeProblems({
      tags,
      difficulty,
      count,
      skip,
    });

    return Response.json({ problems, count: problems.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[/api/problems/leetcode] Error:', message);
    return Response.json({ error: message }, { status: 502 });
  }
}
