// The round engine against the real DB, with the model calls mocked: the
// path the text/HTTP conversation route takes on every turn.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getInterview, getTranscript } from '@/lib/db/repo/interviews';
import { getResume, updateResume } from '@/lib/db/repo/resumes';
import { makeInterview, makeResume, makeUser } from '@/test/integration/fixtures';
import { GREETING_USER_MESSAGE } from './prompt';
import { ENDING_LINES, IDLE_LINES } from './round';
import { ensureContextPack, refreshSummary, runTurn, type TurnResult } from './session';

const calls = vi.hoisted(() => ({ messages: [] as unknown[], system: [] as string[] }));

vi.mock('./interviewer', () => ({
  async *streamInterviewerTurn(system: string, messages: unknown[]) {
    calls.system.push(system);
    calls.messages.push(messages);
    yield 'Nice. ';
    yield 'What did you build?';
  },
  summarizeTurns: vi.fn(async () => ({ claims: ['Built a portal'], openProbes: ['Scale?'] })),
}));

vi.mock('./projects', () => ({
  extractProjectCards: vi.fn(async () => [
    { name: 'Portal', summary: 'A portal.', stack: ['Next.js'], role: 'Lead', highlights: [] },
  ]),
}));

const U = 'user_round';
const T0 = Date.UTC(2026, 11, 18, 9, 0, 0);
const at = (s: number) => T0 + s * 1000;

async function drain(r: TurnResult): Promise<string> {
  if (r.kind !== 'stream') throw new Error(`expected a stream, got ${r.kind}`);
  let out = '';
  for await (const c of r.chunks) out += c;
  return out;
}

async function fresh(id: string) {
  return (await getInterview(U, id))!;
}

let id: string;

beforeEach(async () => {
  // session.ts stamps some times with Date.now() (e.g. the silence clock after
  // an interviewer turn) while the tests pass T0-based times. Freeze only Date
  // at T0 so both agree whatever the real clock says; timers stay real, so
  // the DB driver keeps working.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  calls.messages.length = 0;
  calls.system.length = 0;
  await makeUser(U);
  id = (await makeInterview(U, 'technical_screen')).id;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('runTurn', () => {
  it('start greets, saves both turns and starts the silence clock', async () => {
    const r = await runTurn(U, await fresh(id), { action: 'start' }, T0);
    expect(r).toMatchObject({ kind: 'stream', ended: null });
    expect(await drain(r)).toBe('Nice. What did you build?');

    const t = await getTranscript(U, id);
    expect(t.map((x) => [x.turn_index, x.speaker, x.text])).toEqual([
      [0, 'user', GREETING_USER_MESSAGE],
      [1, 'ai', 'Nice. What did you build?'],
    ]);
    const row = await fresh(id);
    expect(row.round_state).toMatchObject({ phase: 0, questionsInPhase: 1, idleLevel: 0 });
    expect(row.round_state?.awaitingSince).not.toBeNull();
    expect(row.round_state?.questions).toEqual([
      { phase: 0, turn: 1, text: 'What did you build?' },
    ]);
  });

  it('repeat start replays the last interviewer turn without a model call', async () => {
    await drain(await runTurn(U, await fresh(id), { action: 'start' }, T0));
    const r = await runTurn(U, await fresh(id), { action: 'start' }, at(5));
    expect(r).toMatchObject({ kind: 'fixed', text: 'Nice. What did you build?' });
    expect(calls.messages).toHaveLength(1);
  });

  it('a double submit gets a conflict and writes nothing', async () => {
    await drain(await runTurn(U, await fresh(id), { action: 'start' }, T0));
    const stale = await fresh(id);
    const first = await runTurn(U, stale, { action: 'message', text: 'I built a portal.' }, at(10));
    const second = await runTurn(
      U,
      stale,
      { action: 'message', text: 'I built a portal.' },
      at(10),
    );
    expect(second).toEqual({ kind: 'conflict' });
    await drain(first);
    expect((await getTranscript(U, id)).filter((t) => t.speaker === 'user')).toHaveLength(2);
  });

  it('sends the same system prompt on every turn', async () => {
    await drain(await runTurn(U, await fresh(id), { action: 'start' }, T0));
    await drain(await runTurn(U, await fresh(id), { action: 'message', text: 'Hi' }, at(10)));
    expect(calls.system).toHaveLength(2);
    expect(calls.system[0]).toBe(calls.system[1]);
  });

  it('idle: nudge at 20 s, check-in at 60 s, end at 3 min with the interview saved', async () => {
    await drain(await runTurn(U, await fresh(id), { action: 'start' }, T0));
    const since = (await fresh(id)).round_state!.awaitingSince!;
    const idle = async (s: number) =>
      runTurn(U, await fresh(id), { action: 'idle' }, since + s * 1000);

    expect(await idle(10)).toMatchObject({ kind: 'fixed', idle: 'none', nextIdleInSec: 10 });
    expect(await idle(21)).toMatchObject({ idle: 'nudge', text: IDLE_LINES.nudge });
    expect(await idle(30)).toMatchObject({ idle: 'none' });
    expect(await idle(61)).toMatchObject({ idle: 'check_in', text: IDLE_LINES.check_in });
    expect(await idle(181)).toMatchObject({ idle: 'end', ended: 'idle', text: ENDING_LINES.idle });

    const row = await fresh(id);
    expect(row.status).toBe('completed');
    expect(row.ended_at).not.toBeNull();
    expect((await getTranscript(U, id)).map((t) => t.text).slice(-3)).toEqual([
      IDLE_LINES.nudge,
      IDLE_LINES.check_in,
      ENDING_LINES.idle,
    ]);
  });

  it('past the hard cap the next message closes the interview', async () => {
    await drain(await runTurn(U, await fresh(id), { action: 'start' }, T0));
    const r = await runTurn(
      U,
      await fresh(id),
      { action: 'message', text: 'still here' },
      at(26 * 60),
    );
    expect(r).toMatchObject({ kind: 'stream', ended: 'time_cap' });
    await drain(r);
    expect((await fresh(id)).status).toBe('completed');
  });

  it('runs the whole plan and completes', async () => {
    let r = await runTurn(U, await fresh(id), { action: 'start' }, T0);
    await drain(r);
    let ended: string | null = null;
    for (let i = 1; i < 40 && !ended; i++) {
      r = await runTurn(U, await fresh(id), { action: 'message', text: `answer ${i}` }, at(i * 30));
      if (r.kind !== 'stream') throw new Error(r.kind);
      ended = r.ended;
      await drain(r);
    }
    expect(ended).toBe('completed');
    const row = await fresh(id);
    expect(row.status).toBe('completed');
    expect(new Set(row.round_state!.questions.map((q) => q.phase))).toEqual(
      new Set([0, 1, 2, 3, 4, 5]),
    );
  });
});

describe('ensureContextPack', () => {
  it('extracts project cards once for an older resume and plans around them', async () => {
    const resume = await makeResume(U);
    await updateResume(U, resume.id, {
      status: 'ready',
      parsed_text: 'Built Portal with Next.js.',
    });
    const pack = await ensureContextPack(U, await fresh(id));
    expect(pack.projects.map((p) => p.name)).toEqual(['Portal']);
    expect(pack.plan.phases[1].topic).toBe('Portal');
    expect((await getResume(U, resume.id))?.projects).toHaveLength(1);
    // Stored: the second call returns the same pack.
    expect(await ensureContextPack(U, await fresh(id))).toEqual(pack);
  });
});

describe('refreshSummary', () => {
  it('folds turns that left the window into claims and open probes', async () => {
    await drain(await runTurn(U, await fresh(id), { action: 'start' }, T0));
    for (let i = 1; i <= 4; i++) {
      await drain(
        await runTurn(U, await fresh(id), { action: 'message', text: `a${i}` }, at(i * 20)),
      );
    }
    // 10 turns: 4 are outside the last 6.
    await refreshSummary(U, await fresh(id));
    expect((await fresh(id)).round_summary).toEqual({
      v: 1,
      claims: ['Built a portal'],
      openProbes: ['Scale?'],
      coveredThrough: 3,
    });
  });
});
