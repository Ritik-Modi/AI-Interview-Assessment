// GET  /api/interviews/[id]/feedback/rating → { rating } (null if not rated yet).
// POST /api/interviews/[id]/feedback/rating — the candidate rates the whole
// session. Body { rating: 1–5, comment? }. Rating again replaces the old one.
// Ratings are tester feedback; they never change the score.

import { z } from 'zod';
import { requireUserId } from '@/app/src/lib/auth';
import { captureServerEvent } from '@/lib/analytics/server';
import { getInterview } from '@/lib/db/repo/interviews';
import { getRating, rateReport } from '@/lib/db/repo/reports';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ interviewId: string }> };

const bodySchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(1000).optional(),
});

function errorResponse(err: unknown): Response {
  const message = err instanceof Error ? err.message : 'Unknown error';
  if (message.includes('Unauthorized')) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  console.error('[report rating] Error:', message);
  return Response.json({ error: 'Could not save the rating' }, { status: 500 });
}

export async function GET(_req: Request, { params }: Ctx): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { interviewId } = await params;
    const row = await getRating(userId, interviewId);
    return Response.json({
      rating: row ? { rating: row.rating, comment: row.comment } : null,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request, { params }: Ctx): Promise<Response> {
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
    const interview = await getInterview(userId, interviewId);
    if (!interview) return Response.json({ error: 'Interview not found' }, { status: 404 });

    const row = await rateReport(userId, interviewId, parsed.data);
    if (!row) return Response.json({ error: 'Interview not found' }, { status: 404 });

    captureServerEvent(userId, 'report_rated', {
      interview_type: interview.type,
      rating: row.rating,
      has_comment: row.comment !== null,
    });
    return Response.json({ rating: { rating: row.rating, comment: row.comment } }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
