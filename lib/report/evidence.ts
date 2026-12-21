// The evidence a report may cite: transcript turns ("T<turn_index>") and
// code submissions ("S<n>"). Every claim in a report points at these refs,
// and lib/report/verify.ts checks the quotes against this text. Pure.

import type { SpeakerRole } from '@/lib/db/schema';

export type EvidenceSource = 'candidate' | 'interviewer' | 'system' | 'submission';

export type Evidence = {
  /** "T4" for transcript turn_index 4, "S1" for the first submission. */
  ref: string;
  source: EvidenceSource;
  /** The text quotes are checked against (the turn text or the code). */
  text: string;
  /** Facts shown next to a submission (problem, language, tests). Not quotable. */
  meta?: string;
};

export type TurnInput = { turn_index: number; speaker: SpeakerRole; text: string };

export type SubmissionInput = {
  problem_id: string | null;
  problem_title: string | null;
  kind: 'run' | 'submit';
  language: string;
  code: string;
  tests_passed: number | null;
  tests_total: number | null;
  /** Code review notes written by the app on Submit; never quotable. */
  eval_summary?: string | null;
  created_at: Date;
};

/**
 * User-role turns the app writes itself, not the candidate. The text
 * interview starts with a canned "user" message so the model greets first
 * (GREETING_USER_MESSAGE in lib/services/voice-interview.ts; a test keeps
 * the two in sync). Treating it as the candidate's words would let a report
 * quote it as evidence.
 */
export const SYNTHETIC_USER_TURNS = new Set([
  'Hi, I just joined the interview. Please introduce yourself and get started.',
]);

/** Code longer than this is cut for the prompt and for quoting. */
export const MAX_CODE_CHARS = 6000;

function turnSource(t: TurnInput): EvidenceSource {
  if (t.speaker === 'ai') return 'interviewer';
  if (t.speaker === 'system') return 'system';
  return SYNTHETIC_USER_TURNS.has(t.text.trim()) ? 'system' : 'candidate';
}

/**
 * One entry per problem: the last submit, or the last run if the problem was
 * never submitted. Runs and submits before it add noise and tokens.
 */
export function latestPerProblem(subs: SubmissionInput[]): SubmissionInput[] {
  const byProblem = new Map<string, SubmissionInput>();
  const sorted = [...subs].sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
  for (const s of sorted) {
    const key = s.problem_id ?? 'none';
    const prev = byProblem.get(key);
    if (!prev || s.kind === 'submit' || prev.kind === 'run') byProblem.set(key, s);
  }
  return [...byProblem.values()].sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
}

function submissionMeta(s: SubmissionInput, all: SubmissionInput[]): string {
  const parts = [
    s.problem_title ? `Problem: ${s.problem_title}` : 'Problem: unknown',
    `Language: ${s.language}`,
    s.kind === 'submit' ? 'Submitted' : 'Run only (visible tests), never submitted',
  ];
  if (s.tests_total != null && s.tests_passed != null) {
    parts.push(`Tests passed: ${s.tests_passed} of ${s.tests_total}`);
  }
  const mine = all.filter((x) => (x.problem_id ?? 'none') === (s.problem_id ?? 'none'));
  if (mine.length > 1) {
    const runs = mine.filter((x) => x.kind === 'run').length;
    parts.push(
      `Attempts: ${runs} run${runs === 1 ? '' : 's'}, ${mine.length - runs} submit${mine.length - runs === 1 ? '' : 's'}`,
    );
  }
  const notes = s.kind === 'submit' ? s.eval_summary?.trim() : undefined;
  if (notes)
    parts.push(`Reviewer notes (written by the app, not the candidate): ${notes.slice(0, 1000)}`);
  return parts.join('. ');
}

export function buildEvidence(turns: TurnInput[], submissions: SubmissionInput[] = []): Evidence[] {
  const fromTurns = [...turns]
    .sort((a, b) => a.turn_index - b.turn_index)
    .map<Evidence>((t) => ({ ref: `T${t.turn_index}`, source: turnSource(t), text: t.text }));
  const fromSubs = latestPerProblem(submissions).map<Evidence>((s, i) => ({
    ref: `S${i + 1}`,
    source: 'submission',
    text: s.code.slice(0, MAX_CODE_CHARS),
    meta: submissionMeta(s, submissions),
  }));
  return [...fromTurns, ...fromSubs];
}

const WORD = /[\p{L}\p{N}]+/gu;

export function countWords(text: string): number {
  return text.match(WORD)?.length ?? 0;
}

/** Words the candidate actually said (synthetic turns excluded). */
export function candidateWordCount(evidence: Evidence[]): number {
  return evidence
    .filter((e) => e.source === 'candidate')
    .reduce((n, e) => n + countWords(e.text), 0);
}
