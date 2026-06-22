import { getCachedProblems, isCacheFresh } from '@/lib/services/problems-cache';
import { fetchCodeforcesProblems, difficultyToRatingRange } from '@/lib/services/codeforces';
import { fetchLeetcodeProblems } from '@/lib/services/leetcode';
import type { CodingProblem, ProblemDifficulty, ProblemSource } from '@/lib/types/problem';

export const runtime = 'nodejs';

const VALID_DIFFICULTIES = new Set<string>(['easy', 'medium', 'hard']);
const VALID_SOURCES = new Set<string>(['codeforces', 'leetcode', 'github', 'custom']);

export async function GET(request: Request): Promise<Response> {
  try {
    const { searchParams } = new URL(request.url);

    const sourceParam = searchParams.get('source');
    if (sourceParam && !VALID_SOURCES.has(sourceParam)) {
      return Response.json(
        { error: `Invalid source. Must be one of: ${[...VALID_SOURCES].join(', ')}` },
        { status: 400 },
      );
    }
    const source = sourceParam as ProblemSource | undefined;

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
    let count = 20;
    if (countParam) {
      const parsed = parseInt(countParam, 10);
      if (isNaN(parsed) || parsed < 1) {
        return Response.json({ error: 'count must be a positive integer' }, { status: 400 });
      }
      count = Math.min(parsed, 100);
    }

    if (source) {
      const problems = await fetchFromSource(source, { difficulty, tags, count });
      return Response.json({ problems, count: problems.length, source });
    }

    const results = await Promise.allSettled([
      fetchFromSource('github', { difficulty, tags, count }),
      fetchFromSource('leetcode', { difficulty, tags, count }),
      fetchFromSource('codeforces', { difficulty, tags, count }),
    ]);

    const problems: CodingProblem[] = [];
    for (const result of results) {
      if (result.status === 'fulfilled') {
        problems.push(...result.value);
      }
    }

    const limited = problems.slice(0, count);
    return Response.json({ problems: limited, count: limited.length, source: 'all' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[/api/problems] Error:', message);
    return Response.json({ error: message }, { status: 502 });
  }
}

async function fetchFromSource(
  source: ProblemSource,
  opts: { difficulty?: ProblemDifficulty; tags?: string[]; count: number },
): Promise<CodingProblem[]> {
  if (source === 'github' || source === 'custom') {
    const fresh = await isCacheFresh(source);
    if (fresh) {
      return getCachedProblems({
        source,
        difficulty: opts.difficulty,
        tags: opts.tags,
        limit: opts.count,
      });
    }
    return getCachedProblems({
      source,
      difficulty: opts.difficulty,
      tags: opts.tags,
      limit: opts.count,
    });
  }

  if (source === 'leetcode') {
    return fetchLeetcodeProblems({
      difficulty: opts.difficulty,
      tags: opts.tags,
      count: opts.count,
    });
  }

  if (source === 'codeforces') {
    let minRating: number | undefined;
    let maxRating: number | undefined;
    if (opts.difficulty) {
      const range = difficultyToRatingRange(opts.difficulty);
      minRating = range.min;
      maxRating = range.max;
    }
    return fetchCodeforcesProblems({
      tags: opts.tags,
      minRating,
      maxRating,
      count: opts.count,
    });
  }

  return [];
}
