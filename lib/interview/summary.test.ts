import { describe, expect, it } from 'vitest';
import {
  EMPTY_SUMMARY,
  MAX_CLAIMS,
  mergeSummaryUpdate,
  parseRoundSummary,
  RECENT_TURNS,
  turnsToSummarize,
} from './summary';

const turns = (n: number) => Array.from({ length: n }, (_, i) => ({ turn_index: i }));

describe('turnsToSummarize', () => {
  it('waits until 4 turns have left the recent window', () => {
    expect(turnsToSummarize(turns(RECENT_TURNS + 3), -1)).toEqual([]);
    expect(turnsToSummarize(turns(RECENT_TURNS + 4), -1).map((t) => t.turn_index)).toEqual([
      0, 1, 2, 3,
    ]);
  });

  it('skips turns already covered', () => {
    expect(turnsToSummarize(turns(RECENT_TURNS + 6), 3).map((t) => t.turn_index)).toEqual([]);
    expect(turnsToSummarize(turns(RECENT_TURNS + 8), 3).map((t) => t.turn_index)).toEqual([
      4, 5, 6, 7,
    ]);
  });
});

describe('mergeSummaryUpdate', () => {
  it('trims, dedupes and keeps the newest items within the caps', () => {
    const claims = Array.from({ length: 20 }, (_, i) => ` claim ${i} `);
    const s = mergeSummaryUpdate({ claims: [...claims, 'claim 19'], openProbes: [''] }, 9);
    expect(s.claims).toHaveLength(MAX_CLAIMS);
    expect(s.claims.at(-1)).toBe('claim 19');
    expect(s.openProbes).toEqual([]);
    expect(s.coveredThrough).toBe(9);
  });
});

describe('parseRoundSummary', () => {
  it('falls back to empty on bad data', () => {
    expect(parseRoundSummary(null)).toEqual(EMPTY_SUMMARY);
    expect(parseRoundSummary({ claims: 'x' })).toEqual(EMPTY_SUMMARY);
  });
});
