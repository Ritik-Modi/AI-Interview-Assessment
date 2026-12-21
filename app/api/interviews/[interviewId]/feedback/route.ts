// GET  /api/interviews/[id]/feedback → { feedback, report } or 404.
// POST /api/interviews/[id]/feedback → grades the interview against its
// rubric (lib/report) once, then returns the same payload. `report` is the
// rubric view with cited evidence; it is null for reports made before T8.

import { requireUserId } from '@/app/src/lib/auth';
import { captureServerEvent } from '@/lib/analytics/server';
import { getInterview } from '@/lib/db/repo/interviews';
import { createReport, reportPayload } from '@/lib/report/service';

export const runtime = 'nodejs';
// Grading a long transcript with a reasoning model can take a while.
export const maxDuration = 120;

type Ctx = { params: Promise<{ interviewId: string }> };

function errorResponse(err: unknown, label: string): Response {
  const message = err instanceof Error ? err.message : 'Unknown error';
  if (message.includes('Unauthorized')) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  console.error(`[${label}] Error:`, message);
  return Response.json({ error: 'Could not build the report. Try again.' }, { status: 500 });
}

export async function GET(_req: Request, { params }: Ctx): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { interviewId } = await params;

    const interview = await getInterview(userId, interviewId);
    if (!interview) {
      return Response.json({ error: 'Interview not found' }, { status: 404 });
    }

    const payload = await reportPayload(userId, interviewId);
    if (!payload) {
      return Response.json({ error: 'Feedback not found' }, { status: 404 });
    }
    captureServerEvent(userId, 'report_viewed', {
      interview_type: interview.type,
      has_rubric: payload.report !== null,
      first_view: false,
    });
    return Response.json(payload);
  } catch (err) {
    return errorResponse(err, 'GET feedback');
  }
}

export async function POST(_req: Request, { params }: Ctx): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { interviewId } = await params;

    const interview = await getInterview(userId, interviewId);
    if (!interview) {
      return Response.json({ error: 'Interview not found' }, { status: 404 });
    }

    const existing = await reportPayload(userId, interviewId);
    if (existing) {
      captureServerEvent(userId, 'report_viewed', {
        interview_type: interview.type,
        has_rubric: existing.report !== null,
        first_view: false,
      });
      return Response.json(existing);
    }

    // An empty or off-topic interview still gets a report: every item is
    // "insufficient evidence" and no model is called (lib/report/assemble.ts).
    await createReport(userId, interview);
    const payload = await reportPayload(userId, interviewId);
    if (!payload) {
      return Response.json({ error: 'Interview not found' }, { status: 404 });
    }
    captureServerEvent(userId, 'report_viewed', {
      interview_type: interview.type,
      has_rubric: payload.report !== null,
      first_view: true,
    });
    return Response.json(payload, { status: 201 });
  } catch (err) {
    return errorResponse(err, 'POST feedback');
  }
}
