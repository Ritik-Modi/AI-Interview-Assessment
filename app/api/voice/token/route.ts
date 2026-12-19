import { z } from 'zod';
import { requireUserId } from '@/app/src/lib/auth';
import { getInterview, updateInterview } from '@/lib/db/repo/interviews';
import { createVoiceToken, liveKitConfig } from '@/lib/voice/token';
import { chooseVoice, isVoiceKey, voiceFor, type VoiceKey } from '@/lib/voice/voices';

export const runtime = 'nodejs';

// A LiveKit join token for one of the caller's in-progress interviews. The
// token dispatches the interviewer worker (agent/) into the interview's
// room. Body: { interviewId, voice? } where voice is a key from
// lib/voice/voices.ts; it can change until the interview has started.
// Answers { serverUrl, roomName, token, voice }.
//   401 no session · 404 not the caller's interview · 409 not in progress
//   400 bad body · 503 LiveKit keys missing (voice is off; use text)
const bodySchema = z.object({
  interviewId: z.string().min(1),
  voice: z.custom<VoiceKey>(isVoiceKey, 'unknown voice').optional(),
});

export async function POST(req: Request): Promise<Response> {
  try {
    const userId = await requireUserId();
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ error: 'Body must be { interviewId, voice? }' }, { status: 400 });
    }

    const interview = await getInterview(userId, parsed.data.interviewId);
    if (!interview) return Response.json({ error: 'Interview not found' }, { status: 404 });
    if (interview.status !== 'in_progress') {
      return Response.json({ error: 'Interview is not in progress' }, { status: 409 });
    }

    const config = liveKitConfig();
    if (!config) return Response.json({ error: 'Voice is not configured' }, { status: 503 });

    const voice = chooseVoice({
      saved: interview.voice,
      requested: parsed.data.voice,
      started: interview.round_state !== null,
    });
    if (voice !== interview.voice) await updateInterview(userId, interview.id, { voice });

    const join = await createVoiceToken({ config, userId, interviewId: interview.id });
    return Response.json(
      { ...join, voice: { key: voice, name: voiceFor(voice).name } },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('Unauthorized')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    console.error('[voice/token]', message);
    return Response.json({ error: 'Could not create a voice token' }, { status: 500 });
  }
}
