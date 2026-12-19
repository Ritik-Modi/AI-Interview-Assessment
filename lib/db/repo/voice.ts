// Per-turn voice timings (T11). Rows are owned through their interview:
// writes check ownership first, reads join interviews.

import { and, asc, eq, getTableColumns } from 'drizzle-orm';
import { getDb } from '../client';
import {
  interviews,
  voiceHeardGaps,
  voiceTurnMetrics,
  type NewVoiceTurnMetric,
  type VoiceTurnMetric,
} from '../schema';
import { getInterview } from './interviews';
import { isUuid } from './ids';

/**
 * Records one turn's timings. A second row for the same candidate turn
 * replaces the first (a retried turn keeps the latest timings). Returns null
 * and writes nothing if the interview isn't the user's.
 */
export async function upsertVoiceTurnMetric(
  userId: string,
  input: NewVoiceTurnMetric,
): Promise<VoiceTurnMetric | null> {
  if (!(await getInterview(userId, input.interview_id))) return null;
  const set = { ...input, created_at: new Date() };
  const [row] = await getDb()
    .insert(voiceTurnMetrics)
    .values(input)
    .onConflictDoUpdate({
      target: [voiceTurnMetrics.interview_id, voiceTurnMetrics.user_turn_index],
      set,
    })
    .returning();
  return row;
}

/** The interview's turn timings in turn order, or [] if it isn't the user's. */
export async function listVoiceTurnMetrics(
  userId: string,
  interviewId: string,
): Promise<VoiceTurnMetric[]> {
  if (!isUuid(interviewId)) return [];
  return getDb()
    .select(getTableColumns(voiceTurnMetrics))
    .from(voiceTurnMetrics)
    .innerJoin(interviews, eq(interviews.id, voiceTurnMetrics.interview_id))
    .where(and(eq(voiceTurnMetrics.interview_id, interviewId), eq(interviews.user_id, userId)))
    .orderBy(asc(voiceTurnMetrics.user_turn_index));
}

/** Records one heard voice-to-voice gap. Returns false if the interview isn't the user's. */
export async function insertVoiceHeardGap(
  userId: string,
  input: { interview_id: string; heard_ms: number; connection_quality: string | null },
): Promise<boolean> {
  if (!(await getInterview(userId, input.interview_id))) return false;
  await getDb().insert(voiceHeardGaps).values(input);
  return true;
}
