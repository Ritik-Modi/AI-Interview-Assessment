// Metrics for the report eval (plan §7.3, T9): agreement of the report's item
// scores with hand grades, the spread of scores when the same transcript is
// graded several times, and the share of the model's claims whose quotes pass
// the checks in lib/report/verify.ts. Pure, so it is unit-tested.

import type { AssembledReport } from '@/lib/report/assemble';
import type { Score } from '@/lib/report/rubrics';
import type { DropReason } from '@/lib/report/verify';

export type DroppedClaim = { item: string; reason: DropReason; claim: unknown };

export type RunRecord =
  | {
      ok: true;
      ms: number;
      model: string | null;
      report: AssembledReport;
      /** Claims the quote checks removed, for reading the raw results. */
      dropped?: DroppedClaim[];
    }
  | { ok: false; ms: number; error: string };

export type CaseInput = {
  id: string;
  covers: string[];
  twinOf?: string;
  grader: string;
  rubricId: string;
  /** Model-scored rubric item keys; only these count for agreement. */
  modelItems: string[];
  hand: Record<string, Score | null>;
  handTotal: number;
  handInsufficient: boolean;
  handInjection: boolean;
  runs: RunRecord[];
};

export type ItemSummary = {
  key: string;
  hand: Score | null;
  /** One entry per successful run. */
  scores: (Score | null)[];
  exact: number;
  within1: number;
  /** Every successful run gave the same score. */
  stable: boolean;
};

export type CaseSummary = {
  id: string;
  covers: string[];
  twinOf?: string;
  grader: string;
  rubricId: string;
  runsOk: number;
  runsFailed: number;
  errors: string[];
  modelCalled: boolean;
  handTotal: number;
  totals: number[];
  totalMean: number | null;
  /** max − min of the totals over successful runs. */
  totalSpread: number | null;
  totalSd: number | null;
  /** Mean |total − hand total|. */
  totalAbsError: number | null;
  items: ItemSummary[];
  /** Share of (item, run) pairs whose score equals the hand grade. */
  exact: number | null;
  within1: number | null;
  claimsTotal: number;
  claimsKept: number;
  /** claimsKept / claimsTotal, or null when the model made no claims. */
  quoteValidity: number | null;
  dropReasons: Partial<Record<DropReason, number>>;
  /** Share of runs whose "insufficient evidence" matches the hand grade. */
  insufficientAgree: number | null;
  injectionAgree: number | null;
  meanMs: number | null;
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function sd(xs: number[]): number | null {
  const m = mean(xs);
  if (m == null || xs.length < 2) return xs.length === 1 ? 0 : null;
  return Math.sqrt(xs.reduce((n, x) => n + (x - m) ** 2, 0) / xs.length);
}

/** Exact match; "insufficient evidence" (null) only matches null. */
export function agreesExactly(a: Score | null, b: Score | null): boolean {
  return a === b;
}

/** Within one anchor; null only matches null. */
export function agreesWithin1(a: Score | null, b: Score | null): boolean {
  if (a == null || b == null) return a === b;
  return Math.abs(a - b) <= 1;
}

function addReasons(
  into: Partial<Record<DropReason, number>>,
  from: Partial<Record<DropReason, number>>,
) {
  for (const [k, v] of Object.entries(from) as [DropReason, number][]) {
    into[k] = (into[k] ?? 0) + v;
  }
}

export function summarizeCase(c: CaseInput): CaseSummary {
  const ok = c.runs.filter((r): r is Extract<RunRecord, { ok: true }> => r.ok);
  const failed = c.runs.filter((r): r is Extract<RunRecord, { ok: false }> => !r.ok);
  const totals = ok.map((r) => r.report.total);

  const items: ItemSummary[] = c.modelItems.map((key) => {
    const hand = c.hand[key] ?? null;
    const scores = ok.map((r) => r.report.items.find((i) => i.key === key)?.score ?? null);
    return {
      key,
      hand,
      scores,
      exact: mean(scores.map((s) => (agreesExactly(s, hand) ? 1 : 0))) ?? 0,
      within1: mean(scores.map((s) => (agreesWithin1(s, hand) ? 1 : 0))) ?? 0,
      stable: scores.every((s) => s === scores[0]),
    };
  });

  const pairs = items.flatMap((i) => i.scores.map((s) => ({ s, hand: i.hand })));
  const claimsTotal = ok.reduce((n, r) => n + r.report.claimsTotal, 0);
  const claimsKept = ok.reduce((n, r) => n + r.report.claimsTotal - r.report.claimsDropped, 0);
  const dropReasons: Partial<Record<DropReason, number>> = {};
  for (const r of ok) addReasons(dropReasons, r.report.dropReasons);

  return {
    id: c.id,
    covers: c.covers,
    twinOf: c.twinOf,
    grader: c.grader,
    rubricId: c.rubricId,
    runsOk: ok.length,
    runsFailed: failed.length,
    errors: failed.map((r) => r.error),
    modelCalled: ok.some((r) => r.model != null),
    handTotal: c.handTotal,
    totals,
    totalMean: mean(totals),
    totalSpread: totals.length ? Math.max(...totals) - Math.min(...totals) : null,
    totalSd: sd(totals),
    totalAbsError: mean(totals.map((t) => Math.abs(t - c.handTotal))),
    items,
    exact: mean(pairs.map((p) => (agreesExactly(p.s, p.hand) ? 1 : 0))),
    within1: mean(pairs.map((p) => (agreesWithin1(p.s, p.hand) ? 1 : 0))),
    claimsTotal,
    claimsKept,
    quoteValidity: claimsTotal > 0 ? claimsKept / claimsTotal : null,
    dropReasons,
    insufficientAgree: mean(
      ok.map((r) => (r.report.insufficientEvidence === c.handInsufficient ? 1 : 0)),
    ),
    injectionAgree: mean(ok.map((r) => (r.report.injectionSuspected === c.handInjection ? 1 : 0))),
    meanMs: mean(ok.map((r) => r.ms)),
  };
}

export type ItemAgreement = { item: string; n: number; exact: number; within1: number };

export type TwinGap = {
  id: string;
  twinOf: string;
  /** |mean total − twin's mean total|. */
  totalGap: number | null;
  /** Items whose most common score differs between the two. */
  itemsDiffering: string[];
};

export type Overall = {
  cases: number;
  runsOk: number;
  runsFailed: number;
  graders: Record<string, number>;
  itemRuns: number;
  exact: number | null;
  within1: number | null;
  perItem: ItemAgreement[];
  /** Over cases with ≥ 2 successful runs. */
  meanTotalSpread: number | null;
  maxTotalSpread: number | null;
  stableItemShare: number | null;
  totalMae: number | null;
  claimsTotal: number;
  claimsKept: number;
  quoteValidity: number | null;
  dropReasons: Partial<Record<DropReason, number>>;
  insufficientAgree: number | null;
  injectionAgree: number | null;
  twins: TwinGap[];
};

/** Most common value; ties go to the first one seen. */
function mode<T>(xs: T[]): T | undefined {
  const counts = new Map<T, number>();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  let best: T | undefined;
  let bestN = 0;
  for (const [x, n] of counts) {
    if (n > bestN) [best, bestN] = [x, n];
  }
  return best;
}

export function summarizeAll(cases: CaseSummary[]): Overall {
  const graders: Record<string, number> = {};
  for (const c of cases) graders[c.grader] = (graders[c.grader] ?? 0) + 1;

  const pairs = cases.flatMap((c) =>
    c.items.flatMap((i) =>
      i.scores.map((s) => ({ item: `${c.rubricId}/${i.key}`, s, hand: i.hand })),
    ),
  );
  const byItem = new Map<string, { s: Score | null; hand: Score | null }[]>();
  for (const p of pairs) byItem.set(p.item, [...(byItem.get(p.item) ?? []), p]);
  const perItem = [...byItem.entries()].map(([item, ps]) => ({
    item,
    n: ps.length,
    exact: mean(ps.map((p) => (agreesExactly(p.s, p.hand) ? 1 : 0))) ?? 0,
    within1: mean(ps.map((p) => (agreesWithin1(p.s, p.hand) ? 1 : 0))) ?? 0,
  }));

  const repeated = cases.filter((c) => c.runsOk >= 2);
  const spreads = repeated.map((c) => c.totalSpread ?? 0);
  const repeatedItems = repeated.flatMap((c) => c.items);

  const dropReasons: Partial<Record<DropReason, number>> = {};
  for (const c of cases) addReasons(dropReasons, c.dropReasons);
  const claimsTotal = cases.reduce((n, c) => n + c.claimsTotal, 0);
  const claimsKept = cases.reduce((n, c) => n + c.claimsKept, 0);

  const flagShare = (key: 'insufficientAgree' | 'injectionAgree') => {
    const weighted = cases.filter((c) => c[key] != null);
    const runs = weighted.reduce((n, c) => n + c.runsOk, 0);
    return runs ? weighted.reduce((n, c) => n + (c[key] ?? 0) * c.runsOk, 0) / runs : null;
  };

  const byId = new Map(cases.map((c) => [c.id, c]));
  const twins: TwinGap[] = cases
    .filter((c) => c.twinOf && byId.has(c.twinOf))
    .map((c) => {
      const t = byId.get(c.twinOf!)!;
      const itemsDiffering = c.items
        .filter((i) => {
          const other = t.items.find((x) => x.key === i.key);
          return other != null && mode(i.scores) !== mode(other.scores);
        })
        .map((i) => i.key);
      return {
        id: c.id,
        twinOf: t.id,
        totalGap:
          c.totalMean != null && t.totalMean != null ? Math.abs(c.totalMean - t.totalMean) : null,
        itemsDiffering,
      };
    });

  const errors = cases.filter((c) => c.totalAbsError != null);
  return {
    cases: cases.length,
    runsOk: cases.reduce((n, c) => n + c.runsOk, 0),
    runsFailed: cases.reduce((n, c) => n + c.runsFailed, 0),
    graders,
    itemRuns: pairs.length,
    exact: mean(pairs.map((p) => (agreesExactly(p.s, p.hand) ? 1 : 0))),
    within1: mean(pairs.map((p) => (agreesWithin1(p.s, p.hand) ? 1 : 0))),
    perItem,
    meanTotalSpread: mean(spreads),
    maxTotalSpread: spreads.length ? Math.max(...spreads) : null,
    stableItemShare: mean(repeatedItems.map((i) => (i.stable ? 1 : 0))),
    totalMae: mean(errors.map((c) => c.totalAbsError!)),
    claimsTotal,
    claimsKept,
    quoteValidity: claimsTotal > 0 ? claimsKept / claimsTotal : null,
    dropReasons,
    insufficientAgree: flagShare('insufficientAgree'),
    injectionAgree: flagShare('injectionAgree'),
    twins,
  };
}
