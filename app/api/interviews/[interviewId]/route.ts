import { requireUserId } from '@/app/src/lib/auth';
import { trackInterviewCompleted } from '@/lib/analytics/interview';
import { deleteEmptyInterview, getInterview, updateInterview } from '@/lib/db/repo/interviews';

export const runtime = 'nodejs';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ interviewId: string }> },
): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { interviewId } = await params;

    const interview = await getInterview(userId, interviewId);
    if (!interview) {
      return Response.json({ error: 'Interview not found' }, { status: 404 });
    }

    return Response.json({ interview });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ interviewId: string }> },
): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { interviewId } = await params;
    const body = await req.json();

    const interview = await getInterview(userId, interviewId);
    if (!interview) {
      return Response.json({ error: 'Interview not found' }, { status: 404 });
    }

    const updated = await updateInterview(userId, interviewId, {
      status: body.status,
      score: body.score ?? undefined,
      ended_at: body.status === 'completed' || body.status === 'abandoned' ? new Date() : undefined,
    });

    // Count the session once: only when this call is what ended it. If the
    // round engine closed it first, it already sent the event.
    if (updated && interview.status === 'in_progress' && body.status === 'completed') {
      trackInterviewCompleted(userId, interview, 'user_ended');
    }

    return Response.json({ interview: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}

/**
 * Removes a session that never started (no turns, submissions or feedback),
 * e.g. when the coding round could not load its problems. A session with any
 * activity is left alone and the call answers 409.
 */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ interviewId: string }> },
): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { interviewId } = await params;
    const deleted = await deleteEmptyInterview(userId, interviewId);
    if (!deleted) {
      return Response.json({ error: 'Interview not found or already started' }, { status: 409 });
    }
    return new Response(null, { status: 204 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
