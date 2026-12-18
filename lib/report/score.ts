// Scores computed in code (plan §7.3): the judge-scored rubric item and the
// report total. The model never produces a total. Pure.

import { latestPerProblem, type SubmissionInput } from './evidence';
import type { Score } from './rubrics';

/** 1 → 0, 2 → 1/3, 3 → 2/3, 4 → 1. Insufficient evidence (null) → 0. */
export function itemPoints(score: Score | null): number {
  return score == null ? 0 : (score - 1) / 3;
}

/** Weighted total on 0–100. Items with no evidence count as zero. */
export function computeTotal(items: { weight: number; score: Score | null }[]): number {
  const weight = items.reduce((n, i) => n + i.weight, 0);
  if (weight <= 0) return 0;
  const points = items.reduce((n, i) => n + i.weight * itemPoints(i.score), 0);
  return Math.round((100 * points) / weight);
}

/** Model scores outside 1–4 (0 means "no evidence") become null. */
export function toScore(raw: unknown): Score | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const n = Math.round(raw);
  return n >= 1 && n <= 4 ? (n as Score) : null;
}

/** The report is "insufficient evidence" when fewer than half the items could be scored. */
export function isInsufficient(items: { score: Score | null }[]): boolean {
  const scored = items.filter((i) => i.score != null).length;
  return scored * 2 < items.length;
}

export type JudgeScore = {
  score: Score | null;
  /** Mean pass ratio over submitted problems, 0–1, or null with no submits. */
  ratio: number | null;
  /** Per submitted problem, in evidence order: ref, title, passed, total. */
  problems: { ref: string; title: string; passed: number; total: number }[];
};

/** Anchors of the coding rubric's correctness item, in code. */
export function scoreFromRatio(ratio: number): Score {
  if (ratio >= 1) return 4;
  if (ratio >= 0.7) return 3;
  if (ratio >= 0.3) return 2;
  return 1;
}

/**
 * Correctness from the judge: the latest submit per problem (the same list
 * and S<n> numbering as buildEvidence), averaged over problems.
 */
export function judgeCorrectness(subs: SubmissionInput[]): JudgeScore {
  const problems = latestPerProblem(subs)
    .map((s, i) => ({ s, ref: `S${i + 1}` }))
    .filter(({ s }) => s.kind === 'submit' && s.tests_total != null && s.tests_total > 0)
    .map(({ s, ref }) => ({
      ref,
      title: s.problem_title ?? 'the problem',
      passed: Math.max(0, Math.min(s.tests_passed ?? 0, s.tests_total ?? 0)),
      total: s.tests_total ?? 0,
    }));
  if (problems.length === 0) return { score: null, ratio: null, problems };
  const ratio = problems.reduce((n, p) => n + p.passed / p.total, 0) / problems.length;
  return { score: scoreFromRatio(ratio), ratio, problems };
}
