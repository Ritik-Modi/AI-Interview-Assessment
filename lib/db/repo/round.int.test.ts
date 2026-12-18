// Round engine persistence: conditional state saves (one winner per turn),
// a summary that never goes backwards, and "A cannot write B" for the new
// interview columns.

import { beforeEach, describe, expect, it } from 'vitest';
import { buildContextPack } from '@/lib/interview/context-pack';
import { startRound } from '@/lib/interview/round';
import { makeInterview, makeUser } from '@/test/integration/fixtures';
import { getInterview, saveRoundState, saveRoundSummary, setContextPack } from './interviews';

const A = 'user_a';
const B = 'user_b';
let id: string;

const pack = buildContextPack({
  type: 'technical_screen',
  role: 'swe',
  resume: null,
  projects: [],
  weakSkills: [],
});
const summary = (coveredThrough: number) => ({
  v: 1 as const,
  claims: [`c${coveredThrough}`],
  openProbes: [],
  coveredThrough,
});

beforeEach(async () => {
  await makeUser(A);
  await makeUser(B);
  id = (await makeInterview(B)).id;
});

describe('saveRoundState', () => {
  it('saves only when the stored seq matches', async () => {
    const s0 = startRound(Date.now());
    expect(await saveRoundState(B, id, s0, null)).not.toBeNull();
    // A second "first save" loses.
    expect(await saveRoundState(B, id, s0, null)).toBeNull();

    const s1 = { ...s0, seq: 1, phase: 1 };
    expect(await saveRoundState(B, id, s1, 0)).not.toBeNull();
    // Stale writer (still thinks seq is 0) loses.
    expect(await saveRoundState(B, id, { ...s0, seq: 1 }, 0)).toBeNull();
    expect((await getInterview(B, id))?.round_state?.phase).toBe(1);
  });

  it('applies the patch in the same write', async () => {
    const ended = new Date();
    const row = await saveRoundState(B, id, startRound(Date.now()), null, {
      status: 'completed',
      ended_at: ended,
    });
    expect(row?.status).toBe('completed');
  });

  it('A cannot write B', async () => {
    expect(await saveRoundState(A, id, startRound(Date.now()), null)).toBeNull();
    expect(await setContextPack(A, id, pack)).toBeNull();
    expect(await saveRoundSummary(A, id, summary(3))).toBe(false);
    const row = await getInterview(B, id);
    expect(row?.round_state).toBeNull();
    expect(row?.context_pack).toBeNull();
    expect(row?.round_summary).toBeNull();
  });
});

describe('saveRoundSummary', () => {
  it('never replaces a summary that covers more turns', async () => {
    expect(await saveRoundSummary(B, id, summary(3))).toBe(true);
    expect(await saveRoundSummary(B, id, summary(7))).toBe(true);
    expect(await saveRoundSummary(B, id, summary(5))).toBe(false);
    expect((await getInterview(B, id))?.round_summary?.coveredThrough).toBe(7);
  });
});

describe('setContextPack', () => {
  it('stores the pack', async () => {
    await setContextPack(B, id, pack);
    expect((await getInterview(B, id))?.context_pack?.plan.phases).toHaveLength(6);
  });
});
