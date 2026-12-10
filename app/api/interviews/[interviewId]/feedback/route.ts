import { requireUserId } from '@/app/src/lib/auth';
import {
  getFeedback,
  getInterview,
  getTranscript,
  insertFeedback,
  updateInterview,
} from '@/lib/db/repo/interviews';
import { generateFeedback } from '@/lib/services/feedback-generator';
import { modelLabel } from '@/lib/ai/models';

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

    const feedback = await getFeedback(userId, interviewId);
    if (!feedback) {
      return Response.json({ error: 'Feedback not found' }, { status: 404 });
    }

    return Response.json({ feedback });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(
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

    const existing = await getFeedback(userId, interviewId);
    if (existing) {
      return Response.json({ feedback: existing });
    }

    const transcript = await getTranscript(userId, interviewId);
    if (transcript.length < 2) {
      return Response.json(
        { error: 'Not enough transcript data to generate feedback' },
        { status: 400 },
      );
    }

    const result = await generateFeedback(transcript, interview.type, interview.role);

    const feedback = await insertFeedback(userId, {
      interview_id: interviewId,
      score: result.score,
      summary: result.summary,
      strengths: result.strengths,
      weaknesses: result.weaknesses,
      weak_tags: result.weak_tags,
      suggestions: result.suggestions,
      model: modelLabel('report'),
    });

    await updateInterview(userId, interviewId, { score: result.score });

    return Response.json({ feedback }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
