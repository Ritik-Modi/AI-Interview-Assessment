import { describe, expect, it } from 'vitest';
import { codeOnlySubmissions } from '@/test/fixtures/report-transcripts';
import { codingProblems, codingSuggestions, codingSummary } from './coding';

describe('codingProblems', () => {
  it('one entry per problem with the final result, attempts and review notes', () => {
    expect(codingProblems(codeOnlySubmissions)).toEqual([
      {
        ref: 'S1',
        title: 'Two Sum',
        language: 'python',
        submitted: true,
        testsPassed: 10,
        testsTotal: 10,
        runs: 4,
        submits: 1,
        reviewNotes: 'Clean hash-map solution in one pass.',
      },
      {
        ref: 'S2',
        title: 'Maximum Subarray',
        language: 'python',
        submitted: true,
        testsPassed: 6,
        testsTotal: 10,
        runs: 3,
        submits: 1,
        reviewNotes: 'Quadratic nested loops; Kadane would be O(n).',
      },
    ]);
  });

  it('a problem that was only run is marked as never submitted, with no notes', () => {
    const runsOnly = codeOnlySubmissions.filter((s) => s.kind === 'run');
    const [first] = codingProblems(runsOnly);
    expect(first).toMatchObject({ submitted: false, testsPassed: 3, runs: 4, submits: 0 });
    expect(first.reviewNotes).toBeNull();
  });

  it('is empty without submissions', () => {
    expect(codingProblems([])).toEqual([]);
  });
});

describe('codingSummary and codingSuggestions', () => {
  it('state the judge results per problem', () => {
    const problems = codingProblems(codeOnlySubmissions);
    const summary = codingSummary(problems);
    expect(summary).toContain('You worked on 2 problems in python.');
    expect(summary).toContain('Two Sum: your submission passed 10 of 10 tests (5 attempts).');
    expect(summary).toContain(
      'Maximum Subarray: your submission passed 6 of 10 tests (4 attempts).',
    );
    const tips = codingSuggestions(problems);
    expect(tips.some((t) => t.includes('Maximum Subarray') && t.includes('edge cases'))).toBe(true);
    expect(tips.some((t) => t.includes('Two Sum'))).toBe(false);
  });

  it('tells the candidate to submit a problem they only ran', () => {
    const problems = codingProblems(codeOnlySubmissions.filter((s) => s.kind === 'run'));
    expect(codingSummary(problems)).toContain(
      'never submitted; your last run passed 3 of 3 visible tests',
    );
    expect(codingSuggestions(problems)[0]).toMatch(/^Press Submit on Two Sum, Maximum Subarray/);
  });
});
