import { describe, expect, it } from 'vitest';
import { EMPTY_MARKS, idleCheckDelayMs, percentile, turnTimings } from './timing';

describe('turnTimings', () => {
  it('records no STT wait when the final came before VAD end (a split turn)', () => {
    // 7d18f811 turns 2, 4, 14 were stored as stt_final_ms = 0.
    const m = { ...EMPTY_MARKS, vadEndAt: 10_000, sttFinalAt: 9_200, endOfTurnAt: 10_700 };
    expect(turnTimings(m)).toMatchObject({ stt_final_ms: null, end_of_turn_ms: 700 });
  });

  it('gives each stage as an offset from VAD end', () => {
    const t0 = 1_000_000;
    expect(
      turnTimings({
        vadEndAt: t0,
        sttFinalAt: t0 + 310.4,
        endOfTurnAt: t0 + 520,
        llmFirstTokenAt: t0 + 880,
        ttsFirstByteAt: t0 + 1105.6,
      }),
    ).toEqual({
      vad_end_at: new Date(t0),
      stt_final_ms: 310,
      end_of_turn_ms: 520,
      llm_first_token_ms: 880,
      tts_first_byte_ms: 1106,
    });
  });

  it('is null without a VAD end, and clamps later stages that came first to 0', () => {
    expect(turnTimings({ ...EMPTY_MARKS, sttFinalAt: 5 }).stt_final_ms).toBeNull();
    expect(turnTimings({ ...EMPTY_MARKS, vadEndAt: 100, endOfTurnAt: 90 }).end_of_turn_ms).toBe(0);
    expect(turnTimings({ ...EMPTY_MARKS, vadEndAt: 100, sttFinalAt: 100 }).stt_final_ms).toBe(0);
    expect(turnTimings({ ...EMPTY_MARKS, vadEndAt: 100 }).tts_first_byte_ms).toBeNull();
  });
});

describe('percentile', () => {
  it('uses nearest rank and skips nulls', () => {
    const xs = [900, null, 1100, 1000, 1500, 1200];
    expect(percentile(xs, 50)).toBe(1100);
    expect(percentile(xs, 95)).toBe(1500);
    expect(percentile([], 50)).toBeNull();
  });
});

describe('idleCheckDelayMs', () => {
  const now = 50_000;

  it('waits for the engine when it is due later', () => {
    expect(idleCheckDelayMs({ now, serverDueAt: now + 15_000, quietSince: now - 30_000 })).toBe(
      15_000,
    );
  });

  it('waits for 20 s of quiet even when the engine is already due', () => {
    // The engine counts from when the reply was generated, not when it finished playing.
    expect(idleCheckDelayMs({ now, serverDueAt: now - 5_000, quietSince: now - 4_000 })).toBe(
      16_000,
    );
  });

  it('asks nothing when the engine expects no idle check', () => {
    expect(idleCheckDelayMs({ now, serverDueAt: null, quietSince: now })).toBeNull();
  });

  it('never returns a negative delay', () => {
    expect(idleCheckDelayMs({ now, serverDueAt: now - 1, quietSince: now - 60_000 })).toBe(0);
  });
});
