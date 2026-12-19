// Scoring: word error rate, tech-term recall and number accuracy.

import { looseKey, normalizeTokens } from './normalize';

export interface WerCounts {
  substitutions: number;
  deletions: number;
  insertions: number;
  /** Number of reference words. */
  refWords: number;
}

/** Levenshtein alignment over words. */
export function werCounts(ref: string[], hyp: string[]): WerCounts {
  const n = ref.length;
  const m = hyp.length;
  // dp[j] = [cost, subs, dels, ins] for the current row.
  type Cell = [number, number, number, number];
  let prev: Cell[] = Array.from({ length: m + 1 }, (_, j) => [j, 0, 0, j]);
  for (let i = 1; i <= n; i++) {
    const row: Cell[] = [[i, 0, i, 0]];
    for (let j = 1; j <= m; j++) {
      const same = ref[i - 1] === hyp[j - 1];
      const diag = prev[j - 1];
      const up = prev[j];
      const left = row[j - 1];
      const candidates: Cell[] = [
        [diag[0] + (same ? 0 : 1), diag[1] + (same ? 0 : 1), diag[2], diag[3]],
        [up[0] + 1, up[1], up[2] + 1, up[3]],
        [left[0] + 1, left[1], left[2], left[3] + 1],
      ];
      candidates.sort((a, b) => a[0] - b[0]);
      row.push(candidates[0]);
    }
    prev = row;
  }
  const [, substitutions, deletions, insertions] = prev[m];
  return { substitutions, deletions, insertions, refWords: n };
}

export function errorsOf(c: WerCounts): number {
  return c.substitutions + c.deletions + c.insertions;
}

/** WER of one reference/hypothesis pair after normalisation. `loose` compares romanised-Hindi keys. */
export function wer(reference: string, hypothesis: string, loose = false): WerCounts {
  let ref = normalizeTokens(reference);
  let hyp = normalizeTokens(hypothesis);
  if (loose) {
    ref = ref.map(looseKey);
    hyp = hyp.map(looseKey);
  }
  return werCounts(ref, hyp);
}

// ---------------------------------------------------------------------------
// Tech terms

export interface Term {
  /** The first spelling on the line, used in reports. */
  name: string;
  topic: string;
  /** Each spelling as a compact key: normalised, spaces removed. */
  keys: string[];
  /** The spellings as written in the file (sent as keyterms). */
  spellings: string[];
}

export function compact(text: string): string {
  return normalizeTokens(text).join('');
}

/** Parses evals/tech-terms.txt. Duplicate terms (same first key) keep the first topic. */
export function parseTerms(fileText: string): Term[] {
  const terms: Term[] = [];
  const seen = new Set<string>();
  let topic = 'general';
  for (const raw of fileText.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('## ')) {
      topic = line.slice(3).trim();
      continue;
    }
    if (line.startsWith('#')) continue;
    const spellings = line.split(' | ').map((s) => s.trim()).filter(Boolean);
    const keys = [...new Set(spellings.map(compact).filter(Boolean))];
    if (keys.length === 0 || seen.has(keys[0])) continue;
    seen.add(keys[0]);
    terms.push({ name: spellings[0], topic, keys, spellings });
  }
  return terms;
}

/** True when the tokens contain a contiguous window whose joined form equals one of the term's keys. */
export function containsTerm(tokens: string[], term: Term): boolean {
  for (let i = 0; i < tokens.length; i++) {
    let joined = '';
    for (let j = i; j < tokens.length; j++) {
      joined += tokens[j];
      if (term.keys.includes(joined)) return true;
      if (!term.keys.some((k) => k.startsWith(joined))) break;
    }
  }
  return false;
}

export interface TermResult {
  expected: string[];
  recalled: string[];
  missed: string[];
}

/** Terms present in the reference, and which of those the hypothesis also contains. */
export function termRecall(reference: string, hypothesis: string, terms: Term[]): TermResult {
  const ref = normalizeTokens(reference);
  const hyp = normalizeTokens(hypothesis);
  const expected = terms.filter((t) => containsTerm(ref, t));
  const recalled = expected.filter((t) => containsTerm(hyp, t));
  return {
    expected: expected.map((t) => t.name),
    recalled: recalled.map((t) => t.name),
    missed: expected.filter((t) => !recalled.includes(t)).map((t) => t.name),
  };
}

// ---------------------------------------------------------------------------
// Numbers and complexity expressions

const COMPLEXITY_TOKENS = new Set(['n', 'm', 'k', 'v', 'e', 'h', 'w', 'l', 'log', 'pow', 'plus', 'times', 'into', 'sqrt', 'factorial']);

/**
 * Number "units" in normalised tokens: "o n log n", "10 pow 5", "n pow 2",
 * and plain numbers. Each unit is matched whole, so "O of n" heard as
 * "O of n squared" counts as wrong.
 */
export function numberUnits(tokens: string[]): string[] {
  const units: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'o' && i + 1 < tokens.length && (COMPLEXITY_TOKENS.has(tokens[i + 1]) || /^\d+$/.test(tokens[i + 1]))) {
      let j = i + 1;
      while (j < tokens.length && (COMPLEXITY_TOKENS.has(tokens[j]) || /^\d+$/.test(tokens[j]))) j++;
      units.push(`o(${tokens.slice(i + 1, j).join(' ')})`);
      i = j - 1;
      continue;
    }
    const isOperand = /^\d+$/.test(t) || COMPLEXITY_TOKENS.has(t);
    if (isOperand && tokens[i + 1] === 'pow' && tokens[i + 2] !== undefined) {
      units.push(`${t}^${tokens[i + 2]}`);
      i += 2;
      continue;
    }
    if (/^\d+$/.test(t)) units.push(t);
  }
  return units;
}

export interface NumberResult {
  expected: string[];
  matched: string[];
  missed: string[];
}

export function numberAccuracy(reference: string, hypothesis: string): NumberResult {
  const expected = numberUnits(normalizeTokens(reference));
  const pool = numberUnits(normalizeTokens(hypothesis));
  const matched: string[] = [];
  const missed: string[] = [];
  for (const unit of expected) {
    const k = pool.indexOf(unit);
    if (k >= 0) {
      matched.push(unit);
      pool.splice(k, 1);
    } else {
      missed.push(unit);
    }
  }
  return { expected, matched, missed };
}

// ---------------------------------------------------------------------------
// Stats

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}
