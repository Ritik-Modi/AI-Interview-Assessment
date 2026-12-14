// POST /api/problems/hint — the problem comes from the bank by problemId;
// any problem text in the body is ignored.

import { z } from 'zod';
import { requireUserId } from '@/app/src/lib/auth';
import { toPromptProblem } from '@/lib/coding/tests';
import { getProblemForGrading } from '@/lib/db/repo/problems';
import { LIMITS } from '@/lib/executor/piston';
import { generateHint } from '@/lib/services/ai-interview';

export const runtime = 'nodejs';

const bodySchema = z.object({
  problemId: z.string().min(1, 'problemId is required'),
  userCode: z.string().max(LIMITS.maxCodeBytes, 'code is too large').default(''),
  hintLevel: z.enum(['gentle', 'medium', 'strong']).default('gentle'),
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
    const { problemId, userCode, hintLevel } = parsed.data;

    const problem = await getProblemForGrading(problemId);
    if (!problem) return Response.json({ error: 'Problem not found' }, { status: 404 });

    const hint = await generateHint({ problem: toPromptProblem(problem), userCode, hintLevel });
    return Response.json({ hint });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    console.error('[/api/problems/hint] Error:', message);
    return Response.json({ error: 'Hint failed' }, { status: 500 });
  }
}
