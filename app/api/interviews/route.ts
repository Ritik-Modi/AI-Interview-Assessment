import { ensureUser, requireUserId } from '@/app/src/lib/auth';
import { captureServerEvent } from '@/lib/analytics/server';
import { createInterview, listInterviews } from '@/lib/db/repo/interviews';
import { getProblem } from '@/lib/db/repo/problems';
import { getResume } from '@/lib/db/repo/resumes';
import { ensureContextPack } from '@/lib/interview/session';
import type { InterviewType } from '@/lib/db/schema';
import { isVoiceKey } from '@/lib/voice/voices';

export const runtime = 'nodejs';

const VALID_TYPES: InterviewType[] = ['technical_screen', 'coding'];

export async function POST(req: Request): Promise<Response> {
  try {
    // interviews.user_id references users, so make sure the row exists even
    // when the Clerk webhook has not landed (or is not configured) yet.
    const { id: userId } = await ensureUser();
    const body = await req.json();

    const type: InterviewType = body.type;
    if (!VALID_TYPES.includes(type)) {
      return Response.json(
        { error: `type must be one of: ${VALID_TYPES.join(', ')}` },
        { status: 400 },
      );
    }

    const role: string = body.role;
    if (!role || typeof role !== 'string') {
      return Response.json({ error: 'role is required' }, { status: 400 });
    }

    const resumeId: string | null = typeof body.resumeId === 'string' ? body.resumeId : null;
    if (resumeId) {
      const resume = await getResume(userId, resumeId);
      if (!resume) {
        return Response.json({ error: 'Resume not found' }, { status: 404 });
      }
    }

    // Problems from external banks have non-UUID ids and no row to link to.
    const problem = typeof body.problemId === 'string' ? await getProblem(body.problemId) : null;

    // Voice interviews (T12): the interviewer voice and the optional warm-up
    // are picked on the setup page, before the round starts.
    if (body.voice !== undefined && !isVoiceKey(body.voice)) {
      return Response.json({ error: 'Unknown voice' }, { status: 400 });
    }

    const interview = await createInterview({
      user_id: userId,
      type,
      role,
      problem_id: problem?.id ?? null,
      resume_id: resumeId,
      voice: body.voice ?? null,
      warm_up: body.warmUp === true,
    });

    // Pre-session context pack for the round engine. If it fails here, the
    // conversation route builds it on the first turn instead.
    if (type === 'technical_screen') {
      await ensureContextPack(userId, interview).catch((err) =>
        console.error(
          '[interviews] context pack failed',
          interview.id,
          err instanceof Error ? err.message : err,
        ),
      );
    }

    captureServerEvent(userId, 'interview_started', { interview_type: type });
    return Response.json({ interview }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function GET(): Promise<Response> {
  try {
    const userId = await requireUserId();
    const interviews = await listInterviews(userId);
    return Response.json({ interviews });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
