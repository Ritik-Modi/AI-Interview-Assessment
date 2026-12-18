// =====================================================================
// summary.ts — the running interview state the model sees every turn.
//
// Each turn sends: the stable system prompt, this state, the last 6
// transcript turns and the controller directive (prompt.ts).
//   • questions asked: recorded in code by round.ts (RoundState.questions);
//   • claims made and open probes: written by a cheap model call over the
//     turns that have left the 6-turn window (summarizer.ts), batched so it
//     runs about once every 4 turns, not on every turn.
// Pure helpers here; the model call lives in summarizer.ts.
// =====================================================================

import { z } from 'zod';

/** Turns sent verbatim each turn. Older turns are only in the summary. */
export const RECENT_TURNS = 6;
/** Summarise once at least this many turns have left the window unsummarised. */
export const SUMMARY_BATCH = 4;
export const MAX_CLAIMS = 12;
export const MAX_OPEN_PROBES = 6;

export type RoundSummary = {
  v: 1;
  claims: string[];
  openProbes: string[];
  /** Highest transcript turn_index folded into claims/openProbes; -1 = none. */
  coveredThrough: number;
};

export const EMPTY_SUMMARY: RoundSummary = { v: 1, claims: [], openProbes: [], coveredThrough: -1 };

// Plain types for structured output; caps applied in mergeSummaryUpdate().
export const summaryUpdateSchema = z.object({
  claims: z
    .array(z.string())
    .describe(
      'Specific things the candidate said they did, built, know or measured. Full list, merged with the previous one.',
    ),
  openProbes: z
    .array(z.string())
    .describe(
      'Vague or unproven points the interviewer should still dig into. Drop ones already answered.',
    ),
});

export type SummaryUpdate = z.infer<typeof summaryUpdateSchema>;

export function parseRoundSummary(raw: unknown): RoundSummary {
  const r = z
    .object({
      claims: z.array(z.string()),
      openProbes: z.array(z.string()),
      coveredThrough: z.number().int(),
    })
    .safeParse(raw);
  return r.success ? { v: 1, ...r.data } : EMPTY_SUMMARY;
}

/**
 * Which turns to fold into the summary now, by turn_index. Empty when fewer
 * than SUMMARY_BATCH unsummarised turns sit outside the recent window.
 */
export function turnsToSummarize<T extends { turn_index: number }>(
  transcript: T[],
  coveredThrough: number,
): T[] {
  const outside = transcript.slice(0, Math.max(0, transcript.length - RECENT_TURNS));
  const pending = outside.filter((t) => t.turn_index > coveredThrough);
  return pending.length >= SUMMARY_BATCH ? pending : [];
}

const clean = (items: string[], max: number) =>
  [
    ...new Set(
      items
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .map((s) => (s.length > 200 ? `${s.slice(0, 199)}…` : s)),
    ),
  ].slice(-max);

/** Apply a model update. Keeps the newest items when over the caps. */
export function mergeSummaryUpdate(update: SummaryUpdate, coveredThrough: number): RoundSummary {
  return {
    v: 1,
    claims: clean(update.claims, MAX_CLAIMS),
    openProbes: clean(update.openProbes, MAX_OPEN_PROBES),
    coveredThrough,
  };
}
