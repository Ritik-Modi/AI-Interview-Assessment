import { z } from 'zod';
import { requireUserId } from '@/app/src/lib/auth';
import { insertVoiceHeardGap } from '@/lib/db/repo/voice';

export const runtime = 'nodejs';

// One voice-to-voice gap as heard in the candidate's browser (T12, M1 exit
// check; lib/voice/heard-gap.ts). Body: { interviewId, heardMs, quality? }.
//   204 saved · 400 bad body · 401 no session · 404 not the caller's interview
const bodySchema = z.object({
  interviewId: z.string().min(1),
  heardMs: z.number().int().min(1).max(60_000),
  quality: z.enum(['excellent', 'good', 'poor', 'lost', 'unknown']).optional(),
});

export async function POST(req: Request): Promise<Response> {
  try {
    const userId = await requireUserId();
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return Response.json(
        { error: 'Body must be { interviewId, heardMs, quality? }' },
        { status: 400 },
      );
    }
    const saved = await insertVoiceHeardGap(userId, {
      interview_id: parsed.data.interviewId,
      heard_ms: parsed.data.heardMs,
      connection_quality: parsed.data.quality ?? null,
    });
    if (!saved) return Response.json({ error: 'Interview not found' }, { status: 404 });
    return new Response(null, { status: 204 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    console.error('[voice/heard]', message);
    return Response.json({ error: 'Could not save' }, { status: 500 });
  }
}
