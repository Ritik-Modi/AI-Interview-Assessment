// =====================================================================
// session.ts — runs one request against the round engine: loads the
// interview's pack, state and transcript, applies the event, saves the new
// state (conditional on seq), and writes transcript turns. Transport-free:
// the HTTP route streams the result; the voice worker (agent/, T11) calls
// the same functions.
//
// Events:
//   start   — first call: create the state, greet. A repeat start (page
//             reload) replays the last interviewer turn without a model call.
//   message — the candidate answered: next interviewer turn, streamed.
//   idle    — the client's silence timer fired: nudge, check in or end,
//             decided by the server's own clock. Fixed lines, no model call.
// =====================================================================

import 'server-only';
import {
  deleteTranscriptTurns,
  getInterview,
  getRecentWeakTags,
  getTranscript,
  insertTranscriptTurn,
  saveRoundState,
  saveRoundSummary,
  setContextPack,
  updateAiTurnText,
  type InterviewPatch,
} from '@/lib/db/repo/interviews';
import { trackInterviewCompleted } from '@/lib/analytics/interview';
import { getLatestReadyResume, getResume, updateResume } from '@/lib/db/repo/resumes';
import type { Interview, Transcript } from '@/lib/db/schema';
import { buildContextPack, type ContextPack, type ProjectCard } from './context-pack';
import { streamInterviewerTurn, summarizeTurns } from './interviewer';
import { extractProjectCards } from './projects';
import { buildSystemPrompt, buildTurnMessages, GREETING_USER_MESSAGE } from './prompt';
import {
  candidateSpoke,
  checkIdle,
  ENDING_LINES,
  IDLE_LINES,
  interviewerTurnDone,
  nextIdleInSec,
  nextInterviewerTurn,
  startRound,
  type EndReason,
  type IdleAction,
  type PhasePlan,
  type RoundState,
} from './round';
import { EMPTY_SUMMARY, mergeSummaryUpdate, parseRoundSummary, turnsToSummarize } from './summary';

export type TurnEvent =
  | { action: 'start' }
  | { action: 'message'; text: string }
  | { action: 'idle' };

export type TurnResult =
  | {
      kind: 'stream';
      /** Yields the reply; when it finishes, the turn and the new state are saved. */
      chunks: AsyncGenerator<string>;
      phase: PhasePlan;
      /** Transcript turn index of the candidate's turn (the greeting request on start). */
      userTurnIndex: number;
      /** Transcript turn index the reply is saved under once the stream finishes. */
      aiTurnIndex: number;
      /** Set when this reply closes the interview. */
      ended: EndReason | null;
    }
  | {
      kind: 'fixed';
      /** A line to say (replay, nudge, check-in or ending), or null for nothing. */
      text: string | null;
      idle: IdleAction;
      ended: EndReason | null;
      nextIdleInSec: number | null;
    }
  /** Another request changed the state first (double submit). Safe to retry. */
  | { kind: 'conflict' };

const FINAL_PATCH = (now: number): InterviewPatch => ({
  status: 'completed',
  ended_at: new Date(now),
});

/**
 * The interview's context pack, built and stored on first use. Older resumes
 * without project cards get them extracted once (and saved on the resume);
 * if that fails the round uses generic project topics.
 */
export async function ensureContextPack(
  userId: string,
  interview: Interview,
): Promise<ContextPack> {
  if (interview.context_pack?.v === 1) return interview.context_pack;

  let resume = interview.resume_id ? await getResume(userId, interview.resume_id) : null;
  resume ??= await getLatestReadyResume(userId);

  let projects: ProjectCard[] | null = resume?.projects ?? null;
  if (resume && projects === null && resume.parsed_text) {
    try {
      projects = await extractProjectCards(resume.parsed_text);
      await updateResume(userId, resume.id, { projects });
    } catch (err) {
      console.error('[interview] project extraction failed', interview.id, errMessage(err));
      projects = [];
    }
  }

  const pack = buildContextPack({
    type: interview.type,
    role: interview.role,
    resume,
    projects: projects ?? [],
    weakSkills: await getRecentWeakTags(userId),
    warmUp: interview.warm_up,
  });
  await setContextPack(userId, interview.id, pack);
  return pack;
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const nextIndex = (t: Transcript[]) => (t.length ? Math.max(...t.map((x) => x.turn_index)) + 1 : 0);

/** Apply one event to an in-progress interview. */
export async function runTurn(
  userId: string,
  interview: Interview,
  event: TurnEvent,
  now = Date.now(),
): Promise<TurnResult> {
  const pack = await ensureContextPack(userId, interview);
  const plan = pack.plan;
  const prior: RoundState | null = interview.round_state?.v === 1 ? interview.round_state : null;
  const transcript = await getTranscript(userId, interview.id);

  // ─── idle ───
  if (event.action === 'idle') {
    if (!prior)
      return { kind: 'fixed', text: null, idle: 'none', ended: null, nextIdleInSec: null };
    const { state, action } = checkIdle(plan, prior, now);
    if (action === 'none') {
      return {
        kind: 'fixed',
        text: null,
        idle: 'none',
        ended: null,
        nextIdleInSec: nextIdleInSec(prior, now),
      };
    }
    const ended = state.ended?.reason ?? null;
    const text =
      action === 'end'
        ? ENDING_LINES[ended === 'time_cap' ? 'time_cap' : 'idle']
        : IDLE_LINES[action];
    const saved = await saveRoundState(
      userId,
      interview.id,
      state,
      prior.seq,
      ended ? FINAL_PATCH(now) : {},
    );
    if (!saved) return { kind: 'conflict' };
    if (ended && interview.status === 'in_progress') {
      trackInterviewCompleted(userId, interview, ended, now);
    }
    await insertTranscriptTurn(userId, {
      interview_id: interview.id,
      turn_index: nextIndex(transcript),
      speaker: 'ai',
      text,
    });
    return { kind: 'fixed', text, idle: action, ended, nextIdleInSec: nextIdleInSec(state, now) };
  }

  // ─── start (repeat) ───
  if (event.action === 'start' && prior) {
    const lastAi = transcript.filter((t) => t.speaker === 'ai').at(-1)?.text ?? null;
    return {
      kind: 'fixed',
      text: lastAi,
      idle: 'none',
      ended: null,
      nextIdleInSec: nextIdleInSec(prior, now),
    };
  }
  if (event.action === 'message' && !prior) {
    // Interview started before the engine existed, or start was never called.
    return runTurn(userId, interview, { action: 'start' }, now);
  }

  // ─── start (first) or message ───
  const userText = event.action === 'message' ? event.text : GREETING_USER_MESSAGE;
  const afterCandidate = prior ? candidateSpoke(prior) : startRound(now);
  // The reply rules need the turn the candidate answered (cut off or not).
  const reply =
    event.action === 'message'
      ? {
          text: userText,
          lastInterviewerText: transcript.findLast((t) => t.speaker === 'ai')?.text ?? null,
        }
      : undefined;
  const { state, directive } = nextInterviewerTurn(plan, afterCandidate, now, reply);

  // Claim the turn before writing anything, so a double submit can't fork it.
  const claimed = await saveRoundState(userId, interview.id, state, prior?.seq ?? null);
  if (!claimed) return { kind: 'conflict' };

  const userIndex = nextIndex(transcript);
  const userTurn = await insertTranscriptTurn(userId, {
    interview_id: interview.id,
    turn_index: userIndex,
    speaker: 'user',
    text: userText,
  });
  const history = userTurn ? [...transcript, userTurn] : transcript;

  const messages = buildTurnMessages({
    transcript: history,
    pack,
    state,
    summary: parseRoundSummary(interview.round_summary ?? EMPTY_SUMMARY),
    directive,
    now,
  });
  const ended = directive.kind === 'close' ? directive.reason : null;
  const phase = plan.phases[state.phase];

  async function* chunks(): AsyncGenerator<string> {
    let full = '';
    for await (const chunk of streamInterviewerTurn(buildSystemPrompt(pack), messages)) {
      full += chunk;
      yield chunk;
    }
    const aiIndex = userIndex + 1;
    await insertTranscriptTurn(userId, {
      interview_id: interview.id,
      turn_index: aiIndex,
      speaker: 'ai',
      text: full,
    });
    const done = interviewerTurnDone(state, { index: aiIndex, text: full }, Date.now());
    const saved = await saveRoundState(
      userId,
      interview.id,
      done,
      state.seq,
      ended ? FINAL_PATCH(Date.now()) : {},
    );
    if (!saved) console.error('[interview] round state changed during a turn', interview.id);
    else if (ended && interview.status === 'in_progress') {
      trackInterviewCompleted(userId, interview, ended);
    }
  }

  return {
    kind: 'stream',
    chunks: chunks(),
    phase,
    ended,
    userTurnIndex: userIndex,
    aiTurnIndex: userIndex + 1,
  };
}

/** Saved in place of an interviewer turn the candidate cut off before any of it played. */
export const UNHEARD_REPLY = '(interrupted before speaking)';

/**
 * After a barge-in, keeps only what the candidate heard of an interviewer
 * turn, so the transcript, the report and the next turn's history match the
 * call. Call it after the turn's stream has finished (and been saved).
 */
export async function recordHeardReply(
  userId: string,
  interviewId: string,
  aiTurnIndex: number,
  heard: string,
): Promise<boolean> {
  const text = heard.trim() ? `${heard.trim()} …` : UNHEARD_REPLY;
  return updateAiTurnText(userId, interviewId, aiTurnIndex, text);
}

/**
 * Takes back the newest interviewer turn when the candidate never heard any
 * of it (they went on talking before it played), together with the
 * candidate turn it answered, so the voice worker can save what they said
 * before and after as one answer. The round state forgets the question it
 * counted. Returns the earlier candidate text, or null (nothing changed) if
 * that pair is no longer the newest, the state has moved on, the round is
 * over, or the turn is the greeting.
 */
export async function retractUnheardReply(
  userId: string,
  interviewId: string,
  aiTurnIndex: number,
): Promise<string | null> {
  const interview = await getInterview(userId, interviewId);
  const state = interview?.round_state?.v === 1 ? interview.round_state : null;
  if (!interview || interview.status !== 'in_progress' || !state || state.ended) return null;
  const [user, ai] = (await getTranscript(userId, interviewId)).slice(-2);
  const newestPair =
    ai?.speaker === 'ai' &&
    ai.turn_index === aiTurnIndex &&
    user?.speaker === 'user' &&
    user.turn_index === aiTurnIndex - 1 &&
    user.text !== GREETING_USER_MESSAGE;
  if (!newestPair || state.questions.at(-1)?.turn !== aiTurnIndex) return null;

  const rolledBack: RoundState = {
    ...state,
    seq: state.seq + 1,
    questionsInPhase: Math.max(0, state.questionsInPhase - 1),
    questions: state.questions.slice(0, -1),
    awaitingSince: null,
    idleLevel: 0,
  };
  if (!(await saveRoundState(userId, interviewId, rolledBack, state.seq))) return null;
  await deleteTranscriptTurns(userId, interviewId, [user.turn_index, ai.turn_index]);
  return user.text;
}

/**
 * Folds turns that have left the recent window into the running summary.
 * Runs after the response (route `after()`); does nothing until a batch of
 * SUMMARY_BATCH turns is pending. Never throws.
 */
export async function refreshSummary(userId: string, interview: Interview): Promise<void> {
  try {
    const transcript = await getTranscript(userId, interview.id);
    const previous = parseRoundSummary(interview.round_summary ?? EMPTY_SUMMARY);
    const turns = turnsToSummarize(transcript, previous.coveredThrough);
    if (!turns.length) return;
    const update = await summarizeTurns(previous, turns);
    await saveRoundSummary(
      userId,
      interview.id,
      mergeSummaryUpdate(update, turns.at(-1)!.turn_index),
    );
  } catch (err) {
    console.error('[interview] summary update failed', interview.id, errMessage(err));
  }
}
