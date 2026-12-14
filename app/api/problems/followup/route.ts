// POST /api/problems/followup — the problem comes from the bank by
// problemId; any problem text in the body is ignored.

import { z } from 'zod';
import { requireUserId } from '@/app/src/lib/auth';
import { toPromptProblem } from '@/lib/coding/tests';
import { getProblemForGrading } from '@/lib/db/repo/problems';
import { LIMITS } from '@/lib/executor/piston';
import { generateFollowUp } from '@/lib/services/ai-interview';

export const runtime = 'nodejs';

const bodySchema = z.object({
  problemId: z.string().min(1, 'problemId is required'),
  userCode: z.string().max(LIMITS.maxCodeBytes, 'code is too large').default(''),
  conversationHistory: z
    .array(z.object({ role: z.enum(['user', 'interviewer']), text: z.string().max(4000) }))
    .max(40)
    .default([]),
});

export async function POST(request: Request): Promise<Response> {
  try {
    await requireUserId();

    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid body' },
        { status: 400 },
      );
    }
    const { problemId, userCode, conversationHistory } = parsed.data;

    const problem = await getProblemForGrading(problemId);
    if (!problem) return Response.json({ error: 'Problem not found' }, { status: 404 });

    const question = await generateFollowUp({
      problem: toPromptProblem(problem),
      userCode,
      conversationHistory,
    });
    return Response.json({ question });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    console.error('[/api/problems/followup] Error:', message);
    return Response.json({ error: 'Follow-up failed' }, { status: 500 });
  }
}
