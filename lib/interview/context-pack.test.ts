import { describe, expect, it } from 'vitest';
import {
  buildContextPack,
  DIGEST_MAX_CHARS,
  normalizeProjectCards,
  resumeDigest,
} from './context-pack';

const card = (name: string) => ({
  name,
  summary: 'A thing.',
  stack: ['Next.js', 'Next.js', 'Postgres'],
  role: 'Built the backend',
  highlights: ['a', 'b', 'c', 'd'],
});

describe('normalizeProjectCards', () => {
  it('caps at 5 cards, dedupes names and stack, keeps 3 highlights', () => {
    const cards = normalizeProjectCards(['A', 'a', 'B', 'C', 'D', 'E', 'F'].map(card));
    expect(cards.map((c) => c.name)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(cards[0].stack).toEqual(['Next.js', 'Postgres']);
    expect(cards[0].highlights).toHaveLength(3);
  });

  it('returns [] for anything that is not a card list', () => {
    expect(normalizeProjectCards(null)).toEqual([]);
    expect(normalizeProjectCards([{ name: 1 }])).toEqual([]);
  });
});

describe('resumeDigest', () => {
  it('keeps short summaries whole and adds skills', () => {
    expect(resumeDigest('Final-year CSE student.', ['React', 'Go'])).toBe(
      'Final-year CSE student.\nSkills: React, Go.',
    );
  });

  it('cuts long summaries at a sentence boundary to about 800 tokens', () => {
    const long = 'This sentence is padding. '.repeat(300);
    const d = resumeDigest(long, ['React'])!;
    expect(d.length).toBeLessThanOrEqual(DIGEST_MAX_CHARS);
    expect(d.split('\n')[0]).toMatch(/padding\.$/);
    expect(d).toMatch(/Skills: React\.$/);
  });

  it('is null with no resume content', () => {
    expect(resumeDigest(null, null)).toBeNull();
  });
});

describe('buildContextPack', () => {
  it('builds the plan from the first two project cards and the weak skills', () => {
    const pack = buildContextPack({
      type: 'technical_screen',
      role: 'swe',
      resume: { summary: 'Student.', skills: ['Java'] },
      projects: [card('Placement portal'), card('Chat app'), card('Blog')],
      weakSkills: ['sql-joins', 'sql-joins', 'a', 'b', 'c', 'd', 'e'],
    });
    expect(pack.projects).toHaveLength(3);
    expect(pack.weakSkills).toEqual(['sql-joins', 'a', 'b', 'c', 'd']);
    expect(pack.plan.phases.map((p) => p.topic)).toEqual([
      null,
      'Placement portal',
      'Chat app',
      'DBMS and SQL',
      'Operating systems',
      null,
    ]);
  });

  it('works without a resume', () => {
    const pack = buildContextPack({
      type: 'technical_screen',
      role: 'swe',
      resume: null,
      projects: [],
      weakSkills: [],
    });
    expect(pack.resumeDigest).toBeNull();
    expect(pack.plan.phases).toHaveLength(6);
  });
});
