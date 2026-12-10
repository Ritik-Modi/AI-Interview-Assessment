import { describe, expect, it } from 'vitest';
import { normalizeFeedback } from './feedback-generator';

describe('normalizeFeedback', () => {
  it('clamps the score, caps lists and kebab-cases tags', () => {
    const r = normalizeFeedback({
      score: 104.6,
      summary: '  Good.  ',
      strengths: ['a', 'b', 'c', 'd', 'e', 'f'],
      weaknesses: [],
      weak_tags: ['System Design', 'system-design', 'Dynamic Programming!', '  '],
      suggestions: ['x'],
    });
    expect(r.score).toBe(100);
    expect(r.summary).toBe('Good.');
    expect(r.strengths).toHaveLength(5);
    expect(r.weak_tags).toEqual(['system-design', 'dynamic-programming']);
  });

  it('rounds and floors negative scores at 0', () => {
    const base = { summary: '', strengths: [], weaknesses: [], weak_tags: [], suggestions: [] };
    expect(normalizeFeedback({ ...base, score: -3 }).score).toBe(0);
    expect(normalizeFeedback({ ...base, score: 72.4 }).score).toBe(72);
  });
});
