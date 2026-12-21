// The voice worker's merge of a candidate turn whose reply nobody heard
// (interviewer.ts withUnheardTurn → session.ts retractUnheardReply), against
// the real DB with the model mocked. 7d18f811 (19 Dec) saved "So, my, my
// name is Ritik Modi." and "And I am from JCRC University…" as two answers
// with an "(interrupted before speaking)" interviewer turn between them.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getInterview, getTranscript } from '@/lib/db/repo/interviews';
import {
  recordHeardReply,
  retractUnheardReply,
  runTurn,
  type TurnResult,
} from '@/lib/interview/session';
import { makeInterview, makeUser } from '@/test/integration/fixtures';

vi.mock('@/lib/interview/interviewer', () => ({
  async *streamInterviewerTurn() {
    yield 'Nice to meet you. ';
    yield 'What are you working on?';
  },
  summarizeTurns: vi.fn(async () => ({ claims: [], openProbes: [] })),
}));

vi.mock('@/lib/interview/projects', () => ({ extractProjectCards: vi.fn(async () => []) }));

const U = 'user_unheard';
const T0 = Date.UTC(2026, 11, 19, 14, 46, 0);

async function drain(r: TurnResult): Promise<string> {
  if (r.kind !== 'stream') throw new Error(`expected a stream, got ${r.kind}`);
  let out = '';
  for await (const c of r.chunks) out += c;
  return out;
}

async function say(id: string, text: string, at: number) {
  const r = await runTurn(U, (await getInterview(U, id))!, { action: 'message', text }, at);
  await drain(r);
  return r as Extract<TurnResult, { kind: 'stream' }>;
}

let id: string;

beforeEach(async () => {
  await makeUser(U);
  id = (await makeInterview(U, 'technical_screen')).id;
  await drain(await runTurn(U, (await getInterview(U, id))!, { action: 'start' }, T0));
});

describe('retractUnheardReply', () => {
  it('takes back an unheard reply, so the next words are saved as one answer', async () => {
    const first = await say(id, 'So, my, my name is Ritik Modi.', T0 + 20_000);
    await recordHeardReply(U, id, first.aiTurnIndex, ''); // what track() writes on the barge-in
    const before = (await getInterview(U, id))!.round_state!;

    const earlier = await retractUnheardReply(U, id, first.aiTurnIndex);
    expect(earlier).toBe('So, my, my name is Ritik Modi.');

    const after = (await getInterview(U, id))!.round_state!;
    expect(after.questions).toHaveLength(before.questions.length - 1);
    expect(after.questionsInPhase).toBe(before.questionsInPhase - 1);
    expect(after.seq).toBe(before.seq + 1);

    const merged = await say(id, `${earlier} And I am from Jaipur.`, T0 + 23_000);
    expect(merged.userTurnIndex).toBe(first.userTurnIndex);
    const t = await getTranscript(U, id);
    expect(t.map((x) => [x.turn_index, x.speaker, x.text])).toEqual([
      [0, 'user', expect.any(String)],
      [1, 'ai', 'Nice to meet you. What are you working on?'],
      [2, 'user', 'So, my, my name is Ritik Modi. And I am from Jaipur.'],
      [3, 'ai', 'Nice to meet you. What are you working on?'],
    ]);
    expect(t.some((x) => x.text === '(interrupted before speaking)')).toBe(false);
    const state = (await getInterview(U, id))!.round_state!;
    expect(state.questions.at(-1)?.turn).toBe(3);
    expect(state.questionsInPhase).toBe(before.questionsInPhase);
  });

  it('changes nothing once a newer turn exists', async () => {
    const first = await say(id, 'My name is Ritik.', T0 + 20_000);
    await say(id, 'I study at JECRC.', T0 + 40_000);
    const before = (await getInterview(U, id))!.round_state!;

    expect(await retractUnheardReply(U, id, first.aiTurnIndex)).toBeNull();
    expect((await getInterview(U, id))!.round_state).toEqual(before);
    expect(await getTranscript(U, id)).toHaveLength(6);
  });

  it('never takes back the greeting', async () => {
    expect(await retractUnheardReply(U, id, 1)).toBeNull();
    expect(await getTranscript(U, id)).toHaveLength(2);
  });
});
