// Per-problem facts for a coding round, from the code submissions alone:
// final result, language, attempts and the reviewer's notes. A coding round
// writes no transcript turns, so this is what the report can always show,
// even when the rubric items get no score. Pure.

import { latestPerProblem, type SubmissionInput } from './evidence';

export type CodingProblem = {
  /** "S<n>", the same numbering as buildEvidence. */
  ref: string;
  title: string;
  language: string;
  /** True when the final attempt was a Submit (all tests); false = Run only. */
  submitted: boolean;
  testsPassed: number | null;
  testsTotal: number | null;
  runs: number;
  submits: number;
  /** Code review notes from Submit (app-written, not the candidate's words). */
  reviewNotes: string | null;
};

const MAX_NOTES_CHARS = 1000;

/** One entry per problem, in evidence order (S1, S2, …). */
export function codingProblems(subs: SubmissionInput[]): CodingProblem[] {
  const sorted = [...subs].sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
  return latestPerProblem(subs).map((last, i) => {
    const key = last.problem_id ?? 'none';
    const mine = sorted.filter((s) => (s.problem_id ?? 'none') === key);
    const notes = [...mine].reverse().find((s) => s.kind === 'submit' && s.eval_summary?.trim());
    return {
      ref: `S${i + 1}`,
      title: last.problem_title ?? 'Untitled problem',
      language: last.language,
      submitted: last.kind === 'submit',
      testsPassed: last.tests_passed,
      testsTotal: last.tests_total,
      runs: mine.filter((s) => s.kind === 'run').length,
      submits: mine.filter((s) => s.kind === 'submit').length,
      reviewNotes: notes?.eval_summary?.trim().slice(0, MAX_NOTES_CHARS) ?? null,
    };
  });
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function resultLine(p: CodingProblem): string {
  const hasTests = p.testsTotal != null && p.testsPassed != null && p.testsTotal > 0;
  const attempts = plural(p.runs + p.submits, 'attempt');
  if (p.submitted) {
    const tests = hasTests ? `passed ${p.testsPassed} of ${p.testsTotal} tests` : 'was not judged';
    return `${p.title}: your submission ${tests} (${attempts}).`;
  }
  const tests = hasTests
    ? `passed ${p.testsPassed} of ${p.testsTotal} visible tests`
    : 'had no test result';
  return `${p.title}: never submitted; your last run ${tests} (${attempts}).`;
}

/**
 * The report summary for a coding round whose rubric could not be graded
 * (e.g. no spoken explanation). Facts from the judge only.
 */
export function codingSummary(problems: CodingProblem[]): string {
  const langs = [...new Set(problems.map((p) => p.language))].join(', ');
  return [
    `You worked on ${plural(problems.length, 'problem')} in ${langs}.`,
    ...problems.map(resultLine),
    'Most rubric items need you to explain your approach and complexity out loud, so they could not be graded from the code alone.',
  ].join(' ');
}

export function codingSuggestions(problems: CodingProblem[]): string[] {
  const out: string[] = [];
  const unsubmitted = problems.filter((p) => !p.submitted);
  const failing = problems.filter(
    (p) => p.submitted && p.testsTotal != null && (p.testsPassed ?? 0) < p.testsTotal,
  );
  if (unsubmitted.length > 0) {
    out.push(
      `Press Submit on ${unsubmitted.map((p) => p.title).join(', ')}: only submitted code is judged on every test, including hidden ones.`,
    );
  }
  if (failing.length > 0) {
    out.push(
      `Go back to ${failing.map((p) => p.title).join(', ')} and check edge cases (empty input, duplicates, large values) before submitting.`,
    );
  }
  out.push(
    'Say your plan and the time and space complexity out loud before and while you code; that is what the approach, complexity and communication items grade.',
  );
  return out;
}
