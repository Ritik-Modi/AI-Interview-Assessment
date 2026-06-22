import { requireUserId } from '@/app/src/lib/auth';
import { generateFollowUp } from '@/lib/services/ai-interview';
import type { CodingProblem } from '@/lib/types/problem';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  try {
    await requireUserId();
    const body = await request.json();

    const { problem, userCode, conversationHistory = [] } = body as {
      problem: CodingProblem;
      userCode: string;
      conversationHistory?: { role: 'user' | 'interviewer'; text: string }[];
    };

    if (!problem?.title || !problem?.description) {
      return Response.json({ error: 'problem with title and description is required' }, { status: 400 });
    }

    const question = await generateFollowUp({ problem, userCode: userCode || '', conversationHistory });
    return Response.json({ question });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: message }, { status: 401 });
    }
    console.error('[/api/problems/followup] Error:', message);
    return Response.json({ error: message }, { status: 500 });
  }
}
