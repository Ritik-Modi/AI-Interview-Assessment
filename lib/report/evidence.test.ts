import { describe, expect, it } from 'vitest';
import { buildGreetingMessages } from '@/lib/services/voice-interview';
import {
  buildEvidence,
  candidateWordCount,
  latestPerProblem,
  MAX_CODE_CHARS,
  SYNTHETIC_USER_TURNS,
  type SubmissionInput,
} from './evidence';

describe('buildEvidence', () => {
  it('labels turns T<turn_index> in order and marks the canned greeting as the app', () => {
    const greeting = buildGreetingMessages()[0].content;
    const ev = buildEvidence([
      { turn_index: 1, speaker: 'ai', text: 'Hi, I am Alex.' },
      { turn_index: 0, speaker: 'user', text: greeting },
      { turn_index: 2, speaker: 'user', text: 'I built a chat app.' },
    ]);
    expect(ev.map((e) => [e.ref, e.source])).toEqual([
      ['T0', 'system'],
      ['T1', 'interviewer'],
      ['T2', 'candidate'],
    ]);
    expect(candidateWordCount(ev)).toBe(5);
  });

  it('knows the interview greeting the app writes as a user turn', () => {
    for (const m of buildGreetingMessages()) expect(SYNTHETIC_USER_TURNS.has(m.content)).toBe(true);
  });

  it('adds one submission per problem as S<n>, with facts in meta and the code as text', () => {
    const at = (m: number) => new Date(Date.UTC(2026, 0, 1, 0, m));
    const base: SubmissionInput = {
      problem_id: 'p1',
      problem_title: 'Two Sum',
      kind: 'run',
      language: 'python',
      code: 'x = 1',
      tests_passed: 1,
      tests_total: 1,
      created_at: at(0),
    };
    const subs: SubmissionInput[] = [
      base,
      {
        ...base,
        kind: 'submit',
        code: 'x = 2',
        tests_passed: 2,
        tests_total: 3,
        created_at: at(1),
      },
      { ...base, code: 'x = 3', created_at: at(2) }, // a run after the submit is ignored
      {
        ...base,
        problem_id: 'p2',
        problem_title: 'LRU',
        code: 'y'.repeat(9000),
        created_at: at(3),
      },
    ];
    expect(latestPerProblem(subs).map((s) => s.code.slice(0, 5))).toEqual(['x = 2', 'yyyyy']);
    const ev = buildEvidence([], subs);
    expect(ev[0]).toMatchObject({ ref: 'S1', source: 'submission', text: 'x = 2' });
    expect(ev[0].meta).toBe('Problem: Two Sum. Language: python. Submitted. Tests passed: 2 of 3');
    expect(ev[1].meta).toContain('never submitted');
    expect(ev[1].text).toHaveLength(MAX_CODE_CHARS);
  });
});
