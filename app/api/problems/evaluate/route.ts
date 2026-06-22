import { requireUserId } from '@/app/src/lib/auth';
import { evaluateSubmission } from '@/lib/services/ai-interview';
import { recordProblemAttempt } from '@/lib/services/problem-selector';
import type { CodingProblem } from '@/lib/types/problem';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  try {
    const userId = await requireUserId();
    const body = await request.json();

    const { problem, userCode, language = 'python' } = body as {
      problem: CodingProblem;
      userCode: string;
      language?: string;
    };

    if (!problem?.title || !problem?.description) {
      return Response.json({ error: 'problem with title and description is required' }, { status: 400 });
    }
    if (!userCode) {
      return Response.json({ error: 'userCode is required' }, { status: 400 });
    }

    const evaluation = await evaluateSubmission({ problem, userCode, language });

    await recordProblemAttempt(userId, problem.id, evaluation.score);

    return Response.json({ evaluation });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: message }, { status: 401 });
    }
    console.error('[/api/problems/evaluate] Error:', message);
    return Response.json({ error: message }, { status: 500 });
  }
}
