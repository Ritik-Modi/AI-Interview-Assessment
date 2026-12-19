// POST /api/interviews/[id]/feedback/chat — "Ask the interviewer about this
// report". Body { messages: [{ role, content }] } (the client keeps the
// history; nothing is stored). Streams plain text. The answer is grounded
// in the stored report and the transcript (lib/report/chat.ts).

import { streamText } from 'ai';
import { requireUserId } from '@/app/src/lib/auth';
import { modelFor } from '@/lib/ai/models';
import { getInterview } from '@/lib/db/repo/interviews';
import { buildChatSystemPrompt, chatBodySchema } from '@/lib/report/chat';
import { chatContext } from '@/lib/report/service';

export const runtime = 'nodejs';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ interviewId: string }> },
): Promise<Response> {
  try {
    const userId = await requireUserId();
    const { interviewId } = await params;

    const parsed = chatBodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid body' },
        { status: 400 },
      );
    }

    if (!(await getInterview(userId, interviewId))) {
      return Response.json({ error: 'Interview not found' }, { status: 404 });
    }
    const ctx = await chatContext(userId, interviewId);
    if (!ctx) {
      return Response.json({ error: 'This report has no rubric to discuss' }, { status: 404 });
    }

    const { feedback, scores } = ctx.stored;
    const result = streamText({
      // Same task as the report itself, so no new model config is needed.
      model: modelFor('report'),
      temperature: 0.2,
      maxOutputTokens: 2000,
      providerOptions: { groq: { reasoningEffort: 'low' } },
      instructions: buildChatSystemPrompt({
        rubric: ctx.rubric,
        total: feedback.score,
        insufficientEvidence: feedback.insufficient_evidence,
        summary: feedback.summary,
        items: scores,
        evidence: ctx.evidence,
      }),
      messages: parsed.data.messages,
      onError: ({ error }) => {
        console.error(
          '[report chat] stream error:',
          error instanceof Error ? error.message : error,
        );
      },
    });
    return result.toTextStreamResponse({ headers: { 'Cache-Control': 'no-cache' } });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    console.error('[report chat] Error:', message);
    return Response.json({ error: 'Chat failed' }, { status: 500 });
  }
}
