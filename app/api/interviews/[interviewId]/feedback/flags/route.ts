// POST /api/interviews/[id]/feedback/flags — the user marks a report claim
// as wrong. Body { rubricScoreId, claimIndex, reason? }. Flags feed the
// calibration set (plan §7.3); they never change the score.

import { z } from 'zod';
import { requireUserId } from '@/app/src/lib/auth';
import { flagClaim } from '@/lib/db/repo/reports';

export const runtime = 'nodejs';

const bodySchema = z.object({
  rubricScoreId: z.string().min(1),
  claimIndex: z.number().int().min(0).max(20),
  reason: z.string().max(500).optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ interviewId: string }> },
): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { interviewId } = await params;
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid body' },
        { status: 400 },
      );
    }
    const flag = await flagClaim(userId, interviewId, parsed.data);
    if (!flag) return Response.json({ error: 'Claim not found' }, { status: 404 });
    return Response.json({ flag: { id: flag.id } }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    console.error('[report flags] Error:', message);
    return Response.json({ error: 'Could not save the flag' }, { status: 500 });
  }
}
