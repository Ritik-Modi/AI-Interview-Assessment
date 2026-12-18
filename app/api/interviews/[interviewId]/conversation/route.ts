import { after } from 'next/server';
import { z } from 'zod';
import { requireUserId } from '@/app/src/lib/auth';
import { getInterview } from '@/lib/db/repo/interviews';
import { refreshSummary, runTurn } from '@/lib/interview/session';

export const runtime = 'nodejs';

// One interviewer turn, driven by the round engine (lib/interview).
//   start / message → the reply as a plain-text stream.
//     Headers: X-Round-Phase (phase kind), X-Round-Ended (reason, when this
//     reply closes the interview).
//   idle → JSON { action, text, ended, nextIdleInSec }. The server decides
//     from its own clock whether the silence deserves a nudge, a check-in or
//     the end, so a client can't skip ahead.
const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start') }),
  z.object({ action: z.literal('message'), text: z.string().trim().min(1).max(4000) }),
  z.object({ action: z.literal('idle') }),
]);

export async function POST(
  req: Request,
  { params }: { params: Promise<{ interviewId: string }> },
): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { interviewId } = await params;

    const interview = await getInterview(userId, interviewId);
    if (!interview) {
      return Response.json({ error: 'Interview not found' }, { status: 404 });
    }
    if (interview.status !== 'in_progress') {
      return Response.json({ error: 'Interview is not in progress' }, { status: 400 });
    }

    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return Response.json(
        { error: 'action must be "start", "idle", or "message" with text' },
        { status: 400 },
      );
    }

    const result = await runTurn(userId, interview, parsed.data);

    if (result.kind === 'conflict') {
      return Response.json({ error: 'Another turn is in progress' }, { status: 409 });
    }

    if (result.kind === 'fixed') {
      if (parsed.data.action === 'idle') {
        return Response.json({
          action: result.idle,
          text: result.text,
          ended: result.ended,
          nextIdleInSec: result.nextIdleInSec,
        });
      }
      // Repeat start (page reload): replay the last interviewer turn.
      return new Response(result.text ?? '', {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' },
      });
    }

    // Fold older turns into the running summary once the reply is out.
    if (parsed.data.action === 'message') after(() => refreshSummary(userId, interview));

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of result.chunks) controller.enqueue(encoder.encode(chunk));
          controller.close();
        } catch (err) {
          controller.error(err);
        }
      },
    });

    const headers: Record<string, string> = {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Round-Phase': result.phase.kind,
    };
    if (result.ended) headers['X-Round-Ended'] = result.ended;
    return new Response(stream, { headers });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
