import { describe, expect, it } from 'vitest';
import type { AssembledReport } from '@/lib/report/assemble';
import type { Score } from '@/lib/report/rubrics';
import { renderMarkdown } from './markdown';
import {
  agreesWithin1,
  summarizeAll,
  summarizeCase,
  type CaseInput,
  type RunRecord,
} from './metrics';

function run(
  scores: Record<string, Score | null>,
  total: number,
  over: Partial<AssembledReport> = {},
): RunRecord {
  return {
    ok: true,
    ms: 100,
    model: 'mock:model',
    report: {
      rubricId: 'technical_screen.v1',
      items: Object.entries(scores).map(([key, score]) => ({
        key,
        label: key,
        weight: 1,
        scoredBy: 'model' as const,
        score,
        claims: [],
      })),
      total,
      insufficientEvidence: false,
      injectionSuspected: false,
      summary: '',
      suggestions: [],
      weakTags: [],
      claimsTotal: 4,
      claimsDropped: 1,
      dropReasons: { quote_not_found: 1 },
      ...over,
    },
  };
}

const base: Omit<CaseInput, 'runs'> = {
  id: 'a',
  covers: ['strong'],
  grader: 'draft',
  rubricId: 'technical_screen.v1',
  modelItems: ['x', 'y'],
  hand: { x: 4, y: 2 },
  handTotal: 67,
  handInsufficient: false,
  handInjection: false,
};

describe('agreement', () => {
  it('treats "insufficient evidence" as its own grade', () => {
    expect(agreesWithin1(null, null)).toBe(true);
    expect(agreesWithin1(null, 1)).toBe(false);
    expect(agreesWithin1(2, 3)).toBe(true);
    expect(agreesWithin1(1, 3)).toBe(false);
  });
});

describe('summarizeCase', () => {
  it('computes agreement, spread, quote validity and flags over runs', () => {
    const s = summarizeCase({
      ...base,
      runs: [
        run({ x: 4, y: 2 }, 67),
        run({ x: 3, y: 2 }, 50),
        run({ x: 4, y: null }, 40, { insufficientEvidence: true }),
        { ok: false, ms: 5, error: 'rate limited' },
      ],
    });
    expect(s.runsOk).toBe(3);
    expect(s.runsFailed).toBe(1);
    expect(s.errors).toEqual(['rate limited']);
    expect(s.totals).toEqual([67, 50, 40]);
    expect(s.totalSpread).toBe(27);
    expect(s.totalAbsError).toBeCloseTo((0 + 17 + 27) / 3);
    // 6 item-runs: x 4,3,4 vs 4 → 2 exact, 3 within 1; y 2,2,null vs 2 → 2 exact, 2 within 1.
    expect(s.exact).toBeCloseTo(4 / 6);
    expect(s.within1).toBeCloseTo(5 / 6);
    expect(s.items.map((i) => i.stable)).toEqual([false, false]);
    expect(s.claimsTotal).toBe(12);
    expect(s.claimsKept).toBe(9);
    expect(s.quoteValidity).toBeCloseTo(0.75);
    expect(s.dropReasons).toEqual({ quote_not_found: 3 });
    expect(s.insufficientAgree).toBeCloseTo(2 / 3);
    expect(s.injectionAgree).toBe(1);
  });

  it('reports null rates when every run failed', () => {
    const s = summarizeCase({ ...base, runs: [{ ok: false, ms: 1, error: 'boom' }] });
    expect(s.exact).toBeNull();
    expect(s.totalSpread).toBeNull();
    expect(s.quoteValidity).toBeNull();
  });
});

describe('summarizeAll', () => {
  it('pools item-runs, finds twin gaps and renders Markdown', () => {
    const a = summarizeCase({ ...base, runs: [run({ x: 4, y: 2 }, 67), run({ x: 4, y: 2 }, 67)] });
    const b = summarizeCase({
      ...base,
      id: 'b',
      covers: ['hinglish'],
      twinOf: 'a',
      runs: [run({ x: 3, y: 2 }, 50), run({ x: 3, y: 2 }, 50)],
    });
    const all = summarizeAll([a, b]);
    expect(all.itemRuns).toBe(8);
    expect(all.exact).toBeCloseTo(6 / 8);
    expect(all.perItem).toEqual([
      { item: 'technical_screen.v1/x', n: 4, exact: 0.5, within1: 1 },
      { item: 'technical_screen.v1/y', n: 4, exact: 1, within1: 1 },
    ]);
    expect(all.meanTotalSpread).toBe(0);
    expect(all.stableItemShare).toBe(1);
    expect(all.twins).toEqual([{ id: 'b', twinOf: 'a', totalGap: 17, itemsDiffering: ['x'] }]);
    expect(all.graders).toEqual({ draft: 2 });

    const md = renderMarkdown(
      { date: '2026-12-19 09:00 IST', model: 'mock:model', runsPerCase: 2, gitSha: 'abc1234' },
      all,
      [a, b],
    );
    expect(md).toContain('### Report eval, 2026-12-19 09:00 IST');
    expect(md).toContain('| Item agreement with hand grades, exact | 75% (8 item-runs) |');
    expect(md).toContain('| Twin gap b vs a | 17.0 points; items differing: x |');
    expect(md).toContain('| b | x | 4 | 3, 3 |');
  });
});
