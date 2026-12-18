import { describe, expect, it } from 'vitest';
import type { SubmissionInput } from './evidence';
import { RUBRICS } from './rubrics';
import {
  computeTotal,
  isInsufficient,
  itemPoints,
  judgeCorrectness,
  scoreFromRatio,
  toScore,
} from './score';

describe('computeTotal', () => {
  it('maps 1–4 onto 0–100 with weights', () => {
    expect(computeTotal([{ weight: 1, score: 4 }])).toBe(100);
    expect(computeTotal([{ weight: 1, score: 1 }])).toBe(0);
    // (3·(2/3) + 1·1) / 4 = 0.75
    expect(
      computeTotal([
        { weight: 3, score: 3 },
        { weight: 1, score: 4 },
      ]),
    ).toBe(75);
  });

  it('counts insufficient evidence as zero, not as missing', () => {
    expect(
      computeTotal([
        { weight: 1, score: 4 },
        { weight: 1, score: null },
      ]),
    ).toBe(50);
    expect(computeTotal([{ weight: 2, score: null }])).toBe(0);
  });

  it('is 0 for an empty item list', () => {
    expect(computeTotal([])).toBe(0);
  });

  it('gives the technical-screen rubric total for a known set of scores', () => {
    const scores = {
      project_depth: 4,
      technical_accuracy: 2,
      problem_solving: 3,
      communication: 3,
    };
    const items = RUBRICS.technical_screen.items.map((i) => ({
      weight: i.weight,
      score: scores[i.key as keyof typeof scores] as 1 | 2 | 3 | 4,
    }));
    // (3·1 + 3·(1/3) + 2·(2/3) + 2·(2/3)) / 10 = 6.667 / 10
    expect(computeTotal(items)).toBe(67);
  });

  it('weights sum to a positive number in every rubric', () => {
    for (const r of Object.values(RUBRICS)) {
      expect(r.items.reduce((n, i) => n + i.weight, 0)).toBeGreaterThan(0);
      expect(new Set(r.items.map((i) => i.key)).size).toBe(r.items.length);
    }
  });
});

describe('toScore / itemPoints / isInsufficient', () => {
  it('keeps 1–4 and rounds, turns everything else into null', () => {
    expect([1, 2.4, 3.6, 4].map(toScore)).toEqual([1, 2, 4, 4]);
    expect([0, 5, -1, NaN, '4', null].map(toScore)).toEqual([null, null, null, null, null, null]);
  });

  it('points are linear in the score', () => {
    expect([null, 1, 2, 3, 4].map((s) => itemPoints(s as never))).toEqual([0, 0, 1 / 3, 2 / 3, 1]);
  });

  it('is insufficient when fewer than half the items are scored', () => {
    expect(isInsufficient([{ score: 3 }, { score: null }, { score: null }])).toBe(true);
    expect(isInsufficient([{ score: 3 }, { score: null }])).toBe(false);
    expect(isInsufficient([{ score: null }])).toBe(true);
  });
});

describe('judgeCorrectness', () => {
  const at = (min: number) => new Date(Date.UTC(2026, 11, 18, 10, min));
  const sub = (o: Partial<SubmissionInput>): SubmissionInput => ({
    problem_id: 'p1',
    problem_title: 'Two Sum',
    kind: 'submit',
    language: 'python',
    code: 'print(1)',
    tests_passed: 3,
    tests_total: 3,
    created_at: at(0),
    ...o,
  });

  it('anchors: 100% → 4, 70% → 3, 30% → 2, below → 1', () => {
    expect([1, 0.99, 0.7, 0.69, 0.3, 0.29, 0].map(scoreFromRatio)).toEqual([4, 3, 3, 2, 2, 1, 1]);
  });

  it('uses the latest submit per problem and averages over problems', () => {
    const r = judgeCorrectness([
      sub({ tests_passed: 0, created_at: at(1) }),
      sub({ tests_passed: 3, created_at: at(2) }),
      sub({
        problem_id: 'p2',
        problem_title: 'LRU',
        tests_passed: 1,
        tests_total: 4,
        created_at: at(3),
      }),
    ]);
    expect(r.ratio).toBeCloseTo((1 + 0.25) / 2);
    expect(r.score).toBe(2);
    expect(r.problems).toEqual([
      { ref: 'S1', title: 'Two Sum', passed: 3, total: 3 },
      { ref: 'S2', title: 'LRU', passed: 1, total: 4 },
    ]);
  });

  it('ignores runs (visible tests only) and a run after the submit', () => {
    const r = judgeCorrectness([
      sub({ tests_passed: 0, created_at: at(1) }),
      sub({ kind: 'run', tests_passed: 3, created_at: at(2) }),
    ]);
    expect(r.score).toBe(1);
  });

  it('is null when nothing was submitted', () => {
    expect(judgeCorrectness([sub({ kind: 'run' })])).toMatchObject({ score: null, ratio: null });
    expect(judgeCorrectness([sub({ tests_total: null, tests_passed: null })]).score).toBeNull();
    expect(judgeCorrectness([]).score).toBeNull();
  });

  it('clamps bad counts', () => {
    expect(judgeCorrectness([sub({ tests_passed: 9, tests_total: 3 })]).ratio).toBe(1);
  });
});
