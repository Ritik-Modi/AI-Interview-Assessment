import { requireUserId } from '@/app/src/lib/auth';
import { getInterview } from '@/app/src/lib/db/interviews';
import {
  insertTranscriptTurn,
  getTranscript,
} from '@/app/src/lib/db/transcripts';
import type { SpeakerRole } from '@/app/src/lib/supabase/types';

export const runtime = 'nodejs';

const VALID_SPEAKERS: SpeakerRole[] = ['ai', 'user', 'system'];

export async function POST(
  req: Request,
  { params }: { params: Promise<{ interviewId: string }> },
): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { interviewId } = await params;
    const body = await req.json();

    const interview = await getInterview(interviewId);
    if (!interview) {
      return Response.json({ error: 'Interview not found' }, { status: 404 });
    }
    if (interview.user_id !== userId) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const speaker: SpeakerRole = body.speaker;
    if (!VALID_SPEAKERS.includes(speaker)) {
      return Response.json(
        { error: `speaker must be one of: ${VALID_SPEAKERS.join(', ')}` },
        { status: 400 },
      );
    }

    if (typeof body.turnIndex !== 'number') {
      return Response.json(
        { error: 'turnIndex (number) is required' },
        { status: 400 },
      );
    }

    if (!body.text || typeof body.text !== 'string') {
      return Response.json({ error: 'text is required' }, { status: 400 });
    }

    const turn = await insertTranscriptTurn({
      interview_id: interviewId,
      turn_index: body.turnIndex,
      speaker,
      text: body.text,
    });

    return Response.json({ turn }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ interviewId: string }> },
): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { interviewId } = await params;

    const interview = await getInterview(interviewId);
    if (!interview) {
      return Response.json({ error: 'Interview not found' }, { status: 404 });
    }
    if (interview.user_id !== userId) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const transcript = await getTranscript(interviewId);
    return Response.json({ transcript });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
