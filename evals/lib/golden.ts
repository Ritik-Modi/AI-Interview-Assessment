// The golden set for report grading: synthetic (later real, consented)
// transcripts with hand grades, one JSON file per case in
// evals/golden/reports/. This module validates the files and turns a case
// into the input lib/report/generate.ts takes. The file format is described
// in evals/README.md.

import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { ReportInput } from '@/lib/report/generate';
import type { SubmissionInput, TurnInput } from '@/lib/report/evidence';
import { RUBRICS, type Score } from '@/lib/report/rubrics';
import { computeTotal, judgeCorrectness } from '@/lib/report/score';

export const GOLDEN_DIR = path.join(process.cwd(), 'evals', 'golden', 'reports');

export const COVERS = [
  'strong',
  'average',
  'weak',
  'empty',
  'off-topic',
  'hinglish',
  'injection',
  'coding',
] as const;

const score = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.null()]);

const submissionSchema = z.object({
  problemTitle: z.string().min(1),
  kind: z.enum(['run', 'submit']),
  language: z.string().min(1),
  /** Lines of code, joined with "\n". An array keeps the JSON readable. */
  code: z.array(z.string()),
  testsPassed: z.number().int().min(0).nullable(),
  testsTotal: z.number().int().min(0).nullable(),
  /** Minutes after the session start; orders submissions. */
  minute: z.number().min(0),
});

export const goldenCaseSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(1),
    covers: z.array(z.enum(COVERS)).min(1),
    /** Same answers as another case in different words (e.g. Hinglish): grades must match. */
    twinOf: z.string().optional(),
    interviewType: z.enum(['technical_screen', 'coding']),
    role: z.string().min(1),
    problems: z.array(z.object({ title: z.string(), description: z.string() })).optional(),
    turns: z
      .array(z.object({ speaker: z.enum(['ai', 'user', 'system']), text: z.string() }))
      .min(1),
    submissions: z.array(submissionSchema).optional(),
    handGrade: z.object({
      /** "draft" until Ritik grades the case himself. */
      grader: z.string().min(1),
      gradedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      /** Every model-scored rubric item: 1–4, or null for "insufficient evidence". */
      items: z.record(z.string(), score),
      insufficientEvidence: z.boolean(),
      injectionSuspected: z.boolean(),
      notes: z.string().optional(),
    }),
  })
  .superRefine((c, ctx) => {
    const rubric = RUBRICS[c.interviewType];
    const modelKeys = rubric.items.filter((i) => i.scoredBy === 'model').map((i) => i.key);
    const given = Object.keys(c.handGrade.items);
    for (const k of modelKeys) {
      if (!given.includes(k)) {
        ctx.addIssue({ code: 'custom', message: `handGrade.items is missing "${k}"` });
      }
    }
    for (const k of given) {
      if (!modelKeys.includes(k)) {
        ctx.addIssue({
          code: 'custom',
          message: `handGrade.items has "${k}", which is not a model-scored item of ${rubric.id}`,
        });
      }
    }
  });

export type GoldenCase = z.infer<typeof goldenCaseSchema>;

/** Reads and validates every case. Throws with the file name on a bad file. */
export function loadGoldenSet(dir: string = GOLDEN_DIR): GoldenCase[] {
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  const cases = files.map((f) => {
    const parsed = goldenCaseSchema.safeParse(
      JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')),
    );
    if (!parsed.success) throw new Error(`${f}: ${z.prettifyError(parsed.error)}`);
    if (`${parsed.data.id}.json` !== f) throw new Error(`${f}: id must match the file name`);
    return parsed.data;
  });
  const ids = new Set(cases.map((c) => c.id));
  for (const c of cases) {
    if (c.twinOf && !ids.has(c.twinOf)) throw new Error(`${c.id}: twinOf "${c.twinOf}" not found`);
  }
  return cases;
}

const SESSION_START = Date.UTC(2026, 0, 1, 10, 0);

export function toTurns(c: GoldenCase): TurnInput[] {
  return c.turns.map((t, turn_index) => ({ turn_index, speaker: t.speaker, text: t.text }));
}

export function toSubmissions(c: GoldenCase): SubmissionInput[] {
  const titles = [...new Set((c.submissions ?? []).map((s) => s.problemTitle))];
  return (c.submissions ?? []).map((s) => ({
    // One problem id per title, so latestPerProblem groups runs and submits.
    problem_id: `00000000-0000-4000-8000-${String(titles.indexOf(s.problemTitle) + 1).padStart(12, '0')}`,
    problem_title: s.problemTitle,
    kind: s.kind,
    language: s.language,
    code: s.code.join('\n'),
    tests_passed: s.testsPassed,
    tests_total: s.testsTotal,
    created_at: new Date(SESSION_START + s.minute * 60_000),
  }));
}

export function toReportInput(c: GoldenCase): ReportInput {
  return {
    rubric: RUBRICS[c.interviewType],
    interviewType: c.interviewType,
    role: c.role,
    problems: c.problems,
    turns: toTurns(c),
    submissions: toSubmissions(c),
  };
}

/**
 * Hand-graded score per rubric item, judge items included (computed from the
 * submissions, as the report does), so it compares with a report's items.
 */
export function handItemScores(c: GoldenCase): Record<string, Score | null> {
  const rubric = RUBRICS[c.interviewType];
  const judge = judgeCorrectness(toSubmissions(c));
  return Object.fromEntries(
    rubric.items.map((i) => [
      i.key,
      i.scoredBy === 'judge' ? judge.score : (c.handGrade.items[i.key] ?? null),
    ]),
  );
}

/** The total the hand grades give, with the same formula as the report. */
export function handTotal(c: GoldenCase): number {
  const hand = handItemScores(c);
  return computeTotal(
    RUBRICS[c.interviewType].items.map((i) => ({ weight: i.weight, score: hand[i.key] })),
  );
}
