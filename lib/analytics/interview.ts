// =====================================================================
// interview.ts — the interview_completed event, shared by the round engine
// (lib/interview/session.ts) and the End button (PATCH /api/interviews/[id]).
// Callers send it only on the in_progress → completed change, so a session
// is counted once.
// =====================================================================

import 'server-only';
import type { Interview } from '@/lib/db/schema';
import { captureServerEvent } from './server';

export type CompletionReason = 'completed' | 'idle' | 'time_cap' | 'user_ended';

export function trackInterviewCompleted(
  userId: string,
  interview: Pick<Interview, 'type' | 'started_at'>,
  reason: CompletionReason,
  endedAt: number = Date.now(),
): void {
  const startedAt = new Date(interview.started_at).getTime();
  const durationSec = Number.isFinite(startedAt)
    ? Math.max(0, Math.round((endedAt - startedAt) / 1000))
    : 0;
  captureServerEvent(userId, 'interview_completed', {
    interview_type: interview.type,
    end_reason: reason,
    duration_sec: durationSec,
  });
}
