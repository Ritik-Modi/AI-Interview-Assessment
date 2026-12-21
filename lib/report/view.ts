// The report as the report page reads it (GET/POST
// /api/interviews/[id]/feedback → `report`). Built from the stored rows and
// the evidence, so cited turns can be shown next to each claim. Pure.

import type { Feedback, ReportFlag, RubricRow, RubricScore } from '@/lib/db/schema';
import type { CodingProblem } from './coding';
import type { Evidence, EvidenceSource } from './evidence';

export const EXCERPT_CHARS = 1500;

export type ReportView = {
  rubric: {
    id: string;
    title: string;
    items: RubricRow['items'];
  };
  total: number;
  insufficientEvidence: boolean;
  injectionSuspected: boolean;
  items: {
    key: string;
    label: string;
    weight: number;
    scoredBy: 'model' | 'judge';
    score: number | null;
    rubricScoreId: string | null;
    claims: {
      index: number;
      kind: 'strength' | 'weakness';
      text: string;
      flagged: boolean;
      evidence: { ref: string; quote: string }[];
    }[];
  }[];
  /** Text of every cited turn or submission, keyed by ref. */
  excerpts: Record<string, { source: EvidenceSource; text: string; meta?: string }>;
  /** Per-problem results of a coding round; [] when no code was run. */
  problems: CodingProblem[];
};

export function toReportView(input: {
  feedback: Feedback;
  rubric: RubricRow;
  scores: RubricScore[];
  flags: ReportFlag[];
  evidence: Evidence[];
  problems?: CodingProblem[];
}): ReportView {
  const byKey = new Map(input.scores.map((s) => [s.item_key, s]));
  const flagged = new Set(input.flags.map((f) => `${f.rubric_score_id}:${f.claim_index}`));
  const evByRef = new Map(input.evidence.map((e) => [e.ref, e]));
  const excerpts: ReportView['excerpts'] = {};

  const items = input.rubric.items.map((ri) => {
    const s = byKey.get(ri.key);
    const claims = (s?.claims ?? []).map((c, index) => {
      for (const e of c.evidence) {
        const ev = evByRef.get(e.ref);
        if (ev && !excerpts[e.ref]) {
          excerpts[e.ref] = {
            source: ev.source,
            text: ev.text.slice(0, EXCERPT_CHARS),
            ...(ev.meta ? { meta: ev.meta } : {}),
          };
        }
      }
      return {
        index,
        kind: c.kind,
        text: c.text,
        flagged: s ? flagged.has(`${s.id}:${index}`) : false,
        evidence: c.evidence,
      };
    });
    return {
      key: ri.key,
      label: ri.label,
      weight: ri.weight,
      scoredBy: ri.scoredBy,
      score: s?.score ?? null,
      rubricScoreId: s?.id ?? null,
      claims,
    };
  });

  return {
    rubric: { id: input.rubric.id, title: input.rubric.title, items: input.rubric.items },
    total: input.feedback.score ?? 0,
    insufficientEvidence: input.feedback.insufficient_evidence,
    injectionSuspected: input.feedback.injection_suspected,
    items,
    excerpts,
    problems: input.problems ?? [],
  };
}
