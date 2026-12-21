// Interviews and the rows owned through them (transcripts, code submissions,
// feedback). Child tables have no user_id, so every read joins interviews
// and every write checks interview ownership first. A foreign or unknown
// interview looks the same as a missing one: null or [].

import { and, asc, desc, eq, getTableColumns, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { ContextPack } from '../../interview/context-pack';
import type { RoundState } from '../../interview/round';
import type { RoundSummary } from '../../interview/summary';
import { getDb } from '../client';
import {
  codeSubmissions,
  feedback,
  interviews,
  transcripts,
  type CodeSubmission,
  type Feedback,
  type Interview,
  type NewCodeSubmission,
  type NewFeedback,
  type NewInterview,
  type NewTranscript,
  type Transcript,
} from '../schema';
import { isUuid } from './ids';

export type InterviewPatch = Partial<Pick<NewInterview, 'status' | 'score' | 'ended_at' | 'voice'>>;

// ─── interviews ─────────────────────────────────────────────────────────

export async function createInterview(input: NewInterview): Promise<Interview> {
  const [row] = await getDb().insert(interviews).values(input).returning();
  return row;
}

/** The interview if it exists and belongs to userId, else null. */
export async function getInterview(userId: string, id: string): Promise<Interview | null> {
  if (!isUuid(id)) return null;
  const [row] = await getDb()
    .select()
    .from(interviews)
    .where(and(eq(interviews.id, id), eq(interviews.user_id, userId)))
    .limit(1);
  return row ?? null;
}

/** All of the user's interviews, newest first. */
export async function listInterviews(userId: string): Promise<Interview[]> {
  return getDb()
    .select()
    .from(interviews)
    .where(eq(interviews.user_id, userId))
    .orderBy(desc(interviews.created_at));
}

/**
 * Deletes an interview that never started: still in progress, with no
 * transcript turns, code submissions or feedback. Returns true if a row was
 * deleted. Used when a round fails to load, so it doesn't sit in history.
 */
export async function deleteEmptyInterview(userId: string, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await getDb()
    .delete(interviews)
    .where(
      and(
        eq(interviews.id, id),
        eq(interviews.user_id, userId),
        eq(interviews.status, 'in_progress'),
        sql`not exists (select 1 from ${transcripts} where ${transcripts.interview_id} = ${interviews.id})`,
        sql`not exists (select 1 from ${codeSubmissions} where ${codeSubmissions.interview_id} = ${interviews.id})`,
        sql`not exists (select 1 from ${feedback} where ${feedback.interview_id} = ${interviews.id})`,
      ),
    )
    .returning({ id: interviews.id });
  return rows.length > 0;
}

export async function updateInterview(
  userId: string,
  id: string,
  patch: InterviewPatch,
): Promise<Interview | null> {
  if (!isUuid(id)) return null;
  const [row] = await getDb()
    .update(interviews)
    .set(patch)
    .where(and(eq(interviews.id, id), eq(interviews.user_id, userId)))
    .returning();
  return row ?? null;
}

// ─── round engine (lib/interview) ───────────────────────────────────────

/** Stores the pre-session context pack. Returns null if the interview isn't the user's. */
export async function setContextPack(
  userId: string,
  id: string,
  pack: ContextPack,
): Promise<Interview | null> {
  if (!isUuid(id)) return null;
  const [row] = await getDb()
    .update(interviews)
    .set({ context_pack: pack })
    .where(and(eq(interviews.id, id), eq(interviews.user_id, userId)))
    .returning();
  return row ?? null;
}

/**
 * Saves the round state only if the stored one is still at `expectedSeq`
 * (null = no state yet), so two overlapping turns can't both win. Also
 * applies `patch` (e.g. status 'completed') in the same write. Returns null
 * on a conflict or if the interview isn't the user's.
 */
export async function saveRoundState(
  userId: string,
  id: string,
  state: RoundState,
  expectedSeq: number | null,
  patch: InterviewPatch = {},
): Promise<Interview | null> {
  if (!isUuid(id)) return null;
  const seqMatches =
    expectedSeq === null
      ? isNull(interviews.round_state)
      : sql`(${interviews.round_state} ->> 'seq')::int = ${expectedSeq}`;
  const [row] = await getDb()
    .update(interviews)
    .set({ ...patch, round_state: state })
    .where(and(eq(interviews.id, id), eq(interviews.user_id, userId), seqMatches))
    .returning();
  return row ?? null;
}

/** Saves the running summary unless a newer one (covering more turns) is already stored. */
export async function saveRoundSummary(
  userId: string,
  id: string,
  summary: RoundSummary,
): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await getDb()
    .update(interviews)
    .set({ round_summary: summary })
    .where(
      and(
        eq(interviews.id, id),
        eq(interviews.user_id, userId),
        or(
          isNull(interviews.round_summary),
          lt(sql`(${interviews.round_summary} ->> 'coveredThrough')::int`, summary.coveredThrough),
        ),
      ),
    )
    .returning({ id: interviews.id });
  return rows.length > 0;
}

async function ownsInterview(userId: string, interviewId: string): Promise<boolean> {
  return (await getInterview(userId, interviewId)) !== null;
}

// ─── transcripts ────────────────────────────────────────────────────────

/** Appends a turn. Returns null (and writes nothing) if the interview isn't the user's. */
export async function insertTranscriptTurn(
  userId: string,
  input: NewTranscript,
): Promise<Transcript | null> {
  if (!(await ownsInterview(userId, input.interview_id))) return null;
  const [row] = await getDb().insert(transcripts).values(input).returning();
  return row;
}

/**
 * Replaces the text of one interviewer turn. The voice worker uses it when
 * the candidate barges in, so the transcript keeps what was heard, not what
 * was generated. Candidate turns are never changed. Returns false (and
 * writes nothing) if the interview isn't the user's or the turn isn't an AI turn.
 */
export async function updateAiTurnText(
  userId: string,
  interviewId: string,
  turnIndex: number,
  text: string,
): Promise<boolean> {
  if (!(await ownsInterview(userId, interviewId))) return false;
  const rows = await getDb()
    .update(transcripts)
    .set({ text })
    .where(
      and(
        eq(transcripts.interview_id, interviewId),
        eq(transcripts.turn_index, turnIndex),
        eq(transcripts.speaker, 'ai'),
      ),
    )
    .returning({ id: transcripts.id });
  return rows.length > 0;
}

/**
 * Deletes transcript turns by index. The voice worker uses it to take back
 * an interviewer turn nobody heard, with the candidate turn it answered
 * (session.ts retractUnheardReply). Returns how many rows went.
 */
export async function deleteTranscriptTurns(
  userId: string,
  interviewId: string,
  turnIndexes: number[],
): Promise<number> {
  if (!turnIndexes.length || !(await ownsInterview(userId, interviewId))) return 0;
  const rows = await getDb()
    .delete(transcripts)
    .where(
      and(eq(transcripts.interview_id, interviewId), inArray(transcripts.turn_index, turnIndexes)),
    )
    .returning({ id: transcripts.id });
  return rows.length;
}

/** The interview's turns in order, or [] if it isn't the user's. */
export async function getTranscript(userId: string, interviewId: string): Promise<Transcript[]> {
  if (!isUuid(interviewId)) return [];
  return getDb()
    .select(getTableColumns(transcripts))
    .from(transcripts)
    .innerJoin(interviews, eq(interviews.id, transcripts.interview_id))
    .where(and(eq(transcripts.interview_id, interviewId), eq(interviews.user_id, userId)))
    .orderBy(asc(transcripts.turn_index));
}

// ─── code_submissions ───────────────────────────────────────────────────

/** Records a run or submission. Returns null if the interview isn't the user's. */
export async function insertCodeSubmission(
  userId: string,
  input: NewCodeSubmission,
): Promise<CodeSubmission | null> {
  if (!(await ownsInterview(userId, input.interview_id))) return null;
  const [row] = await getDb().insert(codeSubmissions).values(input).returning();
  return row;
}

/** The interview's submissions, oldest first, or [] if it isn't the user's. */
export async function listCodeSubmissions(
  userId: string,
  interviewId: string,
): Promise<CodeSubmission[]> {
  if (!isUuid(interviewId)) return [];
  return getDb()
    .select(getTableColumns(codeSubmissions))
    .from(codeSubmissions)
    .innerJoin(interviews, eq(interviews.id, codeSubmissions.interview_id))
    .where(and(eq(codeSubmissions.interview_id, interviewId), eq(interviews.user_id, userId)))
    .orderBy(asc(codeSubmissions.created_at));
}

// ─── feedback ───────────────────────────────────────────────────────────

/** The interview's report, or null if there is none or it isn't the user's. */
export async function getFeedback(userId: string, interviewId: string): Promise<Feedback | null> {
  if (!isUuid(interviewId)) return null;
  const [row] = await getDb()
    .select(getTableColumns(feedback))
    .from(feedback)
    .innerJoin(interviews, eq(interviews.id, feedback.interview_id))
    .where(and(eq(feedback.interview_id, interviewId), eq(interviews.user_id, userId)))
    .limit(1);
  return row ?? null;
}

/** Stores the report. Returns null if the interview isn't the user's. */
export async function insertFeedback(userId: string, input: NewFeedback): Promise<Feedback | null> {
  if (!(await ownsInterview(userId, input.interview_id))) return null;
  const [row] = await getDb().insert(feedback).values(input).returning();
  return row;
}

/** Distinct weak tags from the user's most recent reports (default: last 5). */
export async function getRecentWeakTags(userId: string, reports = 5): Promise<string[]> {
  const rows = await getDb()
    .select({ weak_tags: feedback.weak_tags })
    .from(feedback)
    .innerJoin(interviews, eq(interviews.id, feedback.interview_id))
    .where(eq(interviews.user_id, userId))
    .orderBy(desc(feedback.created_at))
    .limit(reports);
  return [...new Set(rows.flatMap((r) => r.weak_tags))];
}
