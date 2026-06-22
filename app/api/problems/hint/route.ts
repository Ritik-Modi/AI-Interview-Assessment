import { requireUserId } from '@/app/src/lib/auth';
import { generateHint } from '@/lib/services/ai-interview';
import type { CodingProblem } from '@/lib/types/problem';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  try {
    await requireUserId();
    const body = await request.json();

    const { problem, userCode, hintLevel = 'gentle' } = body as {
      problem: CodingProblem;
      userCode: string;
      hintLevel?: 'gentle' | 'medium' | 'strong';
    };

    if (!problem?.title || !problem?.description) {
      return Response.json({ error: 'problem with title and description is required' }, { status: 400 });
    }

    const hint = await generateHint({ problem, userCode: userCode || '', hintLevel });
    return Response.json({ hint });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: message }, { status: 401 });
    }
    console.error('[/api/problems/hint] Error:', message);
    return Response.json({ error: message }, { status: 500 });
  }
}
