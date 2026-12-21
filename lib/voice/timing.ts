// =====================================================================
// timing.ts — per-turn latency and silence timing for the voice worker.
// Pure; every input is a millisecond timestamp from the worker's clock.
//
// Per-turn timings: the worker marks when the candidate stopped speaking
// (VAD), when STT gave the final text, when the turn detector committed the
// turn, when the model gave its first token and when TTS gave the first
// audio byte. Stored as offsets from VAD end (voice_turn_metrics).
//
// Idle: the round engine owns the idle rules and its own clock (T7). The
// worker only decides when to ask it, using VAD silence: never while
// anyone is speaking, and never before the line has been quiet for the
// first idle threshold, so a candidate who just said "hmm" isn't nudged.
// =====================================================================

import { IDLE_RULES } from '@/lib/interview/round';

export type TurnMarks = {
  vadEndAt: number | null;
  sttFinalAt: number | null;
  endOfTurnAt: number | null;
  llmFirstTokenAt: number | null;
  ttsFirstByteAt: number | null;
};

export const EMPTY_MARKS: TurnMarks = {
  vadEndAt: null,
  sttFinalAt: null,
  endOfTurnAt: null,
  llmFirstTokenAt: null,
  ttsFirstByteAt: null,
};

export type TurnTimings = {
  vad_end_at: Date | null;
  stt_final_ms: number | null;
  end_of_turn_ms: number | null;
  llm_first_token_ms: number | null;
  tts_first_byte_ms: number | null;
};

/**
 * Offsets from VAD end. An STT final before VAD end belongs to an earlier
 * speech segment of the same turn (the candidate paused, then went on), so it
 * says nothing about this turn's STT wait: null, not 0. Later stages that
 * come first count as 0.
 */
export function turnTimings(m: TurnMarks): TurnTimings {
  const base = m.vadEndAt;
  const since = (t: number | null) =>
    base === null || t === null ? null : Math.max(0, Math.round(t - base));
  const sttEarly = base !== null && m.sttFinalAt !== null && m.sttFinalAt < base;
  return {
    vad_end_at: base === null ? null : new Date(base),
    stt_final_ms: sttEarly ? null : since(m.sttFinalAt),
    end_of_turn_ms: since(m.endOfTurnAt),
    llm_first_token_ms: since(m.llmFirstTokenAt),
    tts_first_byte_ms: since(m.ttsFirstByteAt),
  };
}

/** Nearest-rank percentile (p in 0–100) of the non-null values, or null if there are none. */
export function percentile(values: (number | null)[], p: number): number | null {
  const xs = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (!xs.length) return null;
  const rank = Math.min(xs.length, Math.max(1, Math.ceil((p / 100) * xs.length)));
  return xs[rank - 1];
}

/**
 * Milliseconds from `now` until the worker should send the next idle check,
 * or null for none. `serverDueAt` comes from the engine's nextIdleInSec;
 * `quietSince` is when both sides last went silent.
 */
export function idleCheckDelayMs(opts: {
  now: number;
  serverDueAt: number | null;
  quietSince: number;
  minQuietMs?: number;
}): number | null {
  if (opts.serverDueAt === null) return null;
  const minQuiet = opts.minQuietMs ?? IDLE_RULES.nudgeSec * 1000;
  const due = Math.max(opts.serverDueAt, opts.quietSince + minQuiet);
  return Math.max(0, due - opts.now);
}
