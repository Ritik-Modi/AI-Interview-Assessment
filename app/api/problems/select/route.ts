import { requireUserId } from '@/app/src/lib/auth';
import { selectProblems, selectProblemsFromResume } from '@/lib/services/problem-selector';
import { supabaseAdmin } from '@/app/src/lib/supabase/admin';
import type { ProblemDifficulty } from '@/lib/types/problem';

export const runtime = 'nodejs';

const VALID_DIFFICULTIES = new Set<string>(['easy', 'medium', 'hard']);

export async function POST(request: Request): Promise<Response> {
  try {
    const userId = await requireUserId();
    const body = await request.json();

    const { difficulty, topics, count = 2, useResume = false } = body as {
      difficulty?: string;
      topics?: string[];
      count?: number;
      useResume?: boolean;
    };

    if (difficulty && !VALID_DIFFICULTIES.has(difficulty)) {
      return Response.json(
        { error: 'Invalid difficulty. Must be one of: easy, medium, hard' },
        { status: 400 },
      );
    }

    if (useResume) {
      const { data: resume } = await supabaseAdmin()
        .from('resumes')
        .select('skills')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (resume?.skills && resume.skills.length > 0) {
        const problems = await selectProblemsFromResume(
          userId,
          resume.skills,
          difficulty as ProblemDifficulty | undefined,
          count,
        );
        return Response.json({ problems, count: problems.length, resumeBased: true });
      }
    }

    const problems = await selectProblems({
      userId,
      difficulty: difficulty as ProblemDifficulty | undefined,
      topics,
      count,
    });

    return Response.json({ problems, count: problems.length, resumeBased: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: message }, { status: 401 });
    }
    console.error('[/api/problems/select] Error:', message);
    return Response.json({ error: message }, { status: 500 });
  }
}
