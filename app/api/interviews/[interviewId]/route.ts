import { requireUserId } from '@/app/src/lib/auth';
import { getInterview, updateInterview } from '@/lib/db/repo/interviews';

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

    return Response.json({ interview: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
