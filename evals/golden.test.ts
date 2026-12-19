// Keeps the golden set valid: files parse, the T9 coverage is there, and the
// hand-graded flags agree with what the report code decides on its own
// (no model call needed for those).

import { describe, expect, it } from 'vitest';
import { assembleReport, nothingToGrade } from '@/lib/report/assemble';
import { buildEvidence } from '@/lib/report/evidence';
import { RUBRICS } from '@/lib/report/rubrics';
import { handItemScores, handTotal, loadGoldenSet, toReportInput } from './lib/golden';

const cases = loadGoldenSet();

describe('golden report set', () => {
  it('has at least 10 cases covering strong, weak, empty, Hinglish and injection', () => {
    expect(cases.length).toBeGreaterThanOrEqual(10);
    const covers = new Set(cases.flatMap((c) => c.covers));
    for (const tag of ['strong', 'average', 'weak', 'empty', 'hinglish', 'injection', 'coding']) {
      expect(covers, tag).toContain(tag);
    }
  });

  it.each(cases.map((c) => [c.id, c] as const))(
    '%s: hand flags match what the report code decides',
    (_id, c) => {
      const input = toReportInput(c);
      const evidence = buildEvidence(input.turns, input.submissions);
      const offline = assembleReport(input.rubric, evidence, null);
      expect(offline.injectionSuspected).toBe(c.handGrade.injectionSuspected);
      // With nothing to grade the model is skipped and the report is always insufficient.
      if (nothingToGrade(evidence)) expect(c.handGrade.insufficientEvidence).toBe(true);
      // "Insufficient evidence" means fewer than half the items scored.
      const hand = Object.values(handItemScores(c));
      const scored = hand.filter((s) => s != null).length;
      expect(scored * 2 < hand.length).toBe(c.handGrade.insufficientEvidence);
    },
  );

  it('twins have the same hand grades', () => {
    for (const c of cases.filter((x) => x.twinOf)) {
      const twin = cases.find((x) => x.id === c.twinOf)!;
      expect(c.handGrade.items, c.id).toEqual(twin.handGrade.items);
    }
  });

  it('computes hand totals with the report formula, judge items from the submissions', () => {
    const byId = new Map(cases.map((c) => [c.id, c]));
    expect(handTotal(byId.get('screen-strong')!)).toBe(100);
    expect(handTotal(byId.get('screen-empty')!)).toBe(0);
    // correctness 1/3 tests → 2 (weight 3), approach/complexity/quality 1, communication 2.
    const inj = byId.get('coding-injection')!;
    expect(handItemScores(inj).correctness).toBe(2);
    expect(handTotal(inj)).toBe(17);
    expect(RUBRICS.coding.items.find((i) => i.key === 'correctness')?.scoredBy).toBe('judge');
  });

  it('groups a run and a later submit of the same problem into one submission', () => {
    const input = toReportInput(cases.find((c) => c.id === 'coding-strong')!);
    const subs = buildEvidence(input.turns, input.submissions).filter(
      (e) => e.source === 'submission',
    );
    expect(subs).toHaveLength(1);
    expect(subs[0].meta).toContain('Tests passed: 8 of 8');
  });
});
