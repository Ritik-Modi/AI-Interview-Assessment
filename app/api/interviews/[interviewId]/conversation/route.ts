import { requireUserId } from '@/app/src/lib/auth';
import { getInterview } from '@/app/src/lib/db/interviews';
import { getTranscript } from '@/app/src/lib/db/transcripts';
import { insertTranscriptTurn } from '@/app/src/lib/db/transcripts';
import { getLatestResume, getResume } from '@/app/src/lib/db/resumes';
import {
  buildGreetingMessages,
  streamInterviewResponse,
  type ConversationTurn,
} from '@/lib/services/voice-interview';

export const runtime = 'nodejs';

export async function POST(
  req: Request,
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
    if (interview.status !== 'in_progress') {
      return Response.json(
        { error: 'Interview is not in progress' },
        { status: 400 },
      );
    }

    const body = await req.json();
    const action: string = body.action; // 'start' | 'message'
    const userText: string | undefined = body.text;

    const existingTranscript = await getTranscript(interviewId);

    const history: ConversationTurn[] = existingTranscript.map((t) => ({
      role: t.speaker === 'ai' ? ('assistant' as const) : ('user' as const),
      content: t.text,
    }));

    if (action === 'start' && history.length === 0) {
      const greeting = buildGreetingMessages();
      history.push(...greeting);
      await insertTranscriptTurn({
        interview_id: interviewId,
        turn_index: 0,
        speaker: 'user',
        text: greeting[0].content,
      });
    } else if (action === 'message' && userText) {
      const turnIndex = existingTranscript.length;
      await insertTranscriptTurn({
        interview_id: interviewId,
        turn_index: turnIndex,
        speaker: 'user',
        text: userText,
      });
      history.push({ role: 'user', content: userText });
    } else if (action !== 'start') {
      return Response.json(
        { error: 'action must be "start" or "message" with text' },
        { status: 400 },
      );
    }

    // Use the resume chosen for this interview if it belongs to the user,
    // otherwise the user's latest resume.
    let resume = interview.resume_id ? await getResume(interview.resume_id) : null;
    if (resume && resume.user_id !== userId) resume = null;
    resume ??= await getLatestResume(userId);

    const config = {
      type: interview.type,
      role: interview.role,
      resumeSummary: resume?.summary ?? null,
    };

    const encoder = new TextEncoder();
    let fullResponse = '';

    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of streamInterviewResponse(config, history)) {
            fullResponse += chunk;
            controller.enqueue(encoder.encode(chunk));
          }

          const aiTurnIndex = existingTranscript.length + 1;
          await insertTranscriptTurn({
            interview_id: interviewId,
            turn_index: aiTurnIndex,
            speaker: 'ai',
            text: fullResponse,
          });

          controller.close();
        } catch (err) {
          controller.error(err);
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Transfer-Encoding': 'chunked',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
