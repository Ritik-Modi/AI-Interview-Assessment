// Voice worker writes (T11): per-turn timings and the "what was heard"
// update after a barge-in. Both are owned through the interview, so A can
// never read or change B's rows.

import { beforeEach, describe, expect, it } from 'vitest';
import { voiceTurnMetrics } from '@/lib/db/schema';
import { recordHeardReply, UNHEARD_REPLY } from '@/lib/interview/session';
import { makeInterview, makeUser } from '@/test/integration/fixtures';
import { testDb } from '@/test/integration/test-db';
import {
  getInterview,
  getTranscript,
  insertTranscriptTurn,
  updateInterview,
  updateAiTurnText,
} from './interviews';
import { listVoiceTurnMetrics, upsertVoiceTurnMetric } from './voice';

const A = 'user_a';
const B = 'user_b';
let bInterviewId: string;

beforeEach(async () => {
  await makeUser(A);
  await makeUser(B);
  bInterviewId = (await makeInterview(B, 'technical_screen')).id;
  await insertTranscriptTurn(B, {
    interview_id: bInterviewId,
    turn_index: 0,
    speaker: 'ai',
    text: 'Tell me about your project. What was the hardest part?',
  });
});

const row = (interviewId: string, turn: number) => ({
  interview_id: interviewId,
  user_turn_index: turn,
  ai_turn_index: turn + 1,
  vad_end_at: new Date('2026-12-19T10:00:00Z'),
  stt_final_ms: 320,
  end_of_turn_ms: 540,
  llm_first_token_ms: 900,
  tts_first_byte_ms: 1150,
});

describe('voice_turn_metrics', () => {
  it('stores one row per candidate turn, latest write wins', async () => {
    await upsertVoiceTurnMetric(B, row(bInterviewId, 1));
    await upsertVoiceTurnMetric(B, {
      ...row(bInterviewId, 1),
      tts_first_byte_ms: 980,
      interrupted: true,
    });
    await upsertVoiceTurnMetric(B, row(bInterviewId, 3));
    const rows = await listVoiceTurnMetrics(B, bInterviewId);
    expect(rows.map((r) => [r.user_turn_index, r.tts_first_byte_ms, r.interrupted])).toEqual([
      [1, 980, true],
      [3, 1150, false],
    ]);
  });

  it('A cannot write or read B', async () => {
    expect(await upsertVoiceTurnMetric(A, row(bInterviewId, 1))).toBeNull();
    expect(await testDb().select().from(voiceTurnMetrics)).toHaveLength(0);
    await upsertVoiceTurnMetric(B, row(bInterviewId, 1));
    expect(await listVoiceTurnMetrics(A, bInterviewId)).toEqual([]);
    expect(await listVoiceTurnMetrics(A, 'not-a-uuid')).toEqual([]);
  });
});

describe('barge-in transcript update', () => {
  it('keeps only what the candidate heard', async () => {
    expect(await recordHeardReply(B, bInterviewId, 0, 'Tell me about your project.')).toBe(true);
    expect((await getTranscript(B, bInterviewId))[0].text).toBe('Tell me about your project. …');
    await recordHeardReply(B, bInterviewId, 0, '  ');
    expect((await getTranscript(B, bInterviewId))[0].text).toBe(UNHEARD_REPLY);
  });

  it('never changes a candidate turn', async () => {
    await insertTranscriptTurn(B, {
      interview_id: bInterviewId,
      turn_index: 1,
      speaker: 'user',
      text: 'My answer',
    });
    expect(await recordHeardReply(B, bInterviewId, 1, 'My')).toBe(false);
    expect((await getTranscript(B, bInterviewId))[1].text).toBe('My answer');
  });

  it('A cannot change B', async () => {
    expect(await updateAiTurnText(A, bInterviewId, 0, 'rewritten')).toBe(false);
    expect((await getTranscript(B, bInterviewId))[0].text).toMatch(/^Tell me about/);
  });
});

describe('interview voice', () => {
  it('is saved on the interview and only by its owner', async () => {
    expect(await updateInterview(A, bInterviewId, { voice: 'lohi' })).toBeNull();
    await updateInterview(B, bInterviewId, { voice: 'tripti' });
    expect((await getInterview(B, bInterviewId))?.voice).toBe('tripti');
  });
});
