import { describe, expect, it } from 'vitest';
import { HeardGapMeter, type AgentTurnState } from './heard-gap';

/** A timeline of 20 ms samples. Each span sets mic/agent levels and the agent state. */
type Span = { ms: number; mic?: number; agent?: number; state?: AgentTurnState };

function run(spans: Span[], meter = new HeardGapMeter()): number[] {
  const gaps: number[] = [];
  let t = 0;
  for (const s of spans) {
    for (let end = t + s.ms; t < end; t += 20) {
      const g = meter.sample(t, s.mic ?? 0, s.agent ?? 0, s.state ?? null);
      if (g !== null) gaps.push(g);
    }
  }
  return gaps;
}

const SPEECH = 0.1; // above overlapMicLevel
const SOFT = 0.04; // speech, but quieter than the overlap threshold
const ECHO = 0.03; // what an echo-cancelled interviewer leaves on the mic
const AUDIO = 0.2;

describe('HeardGapMeter', () => {
  it('measures from the end of the answer to the first interviewer audio', () => {
    const gaps = run([
      { ms: 2000, agent: AUDIO, state: 'speaking' },
      { ms: 500, state: 'listening' },
      { ms: 1500, mic: SOFT, state: 'listening' },
      { ms: 1200, state: 'thinking' },
      { ms: 1000, agent: AUDIO, state: 'speaking' },
    ]);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toBeGreaterThanOrEqual(1200);
    expect(gaps[0]).toBeLessThanOrEqual(1220);
  });

  it('counts the reply after a barge-in, when the answer was all said over the interviewer', () => {
    const gaps = run([
      { ms: 1000, agent: AUDIO, state: 'speaking' },
      // The candidate talks over the interviewer, who stops (interrupted).
      { ms: 600, mic: SPEECH, agent: AUDIO, state: 'speaking' },
      { ms: 1500, state: 'thinking' },
      { ms: 500, agent: AUDIO, state: 'speaking' },
    ]);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toBeGreaterThanOrEqual(1500);
  });

  it('ignores echo of the interviewer on the mic', () => {
    const gaps = run([
      { ms: 2000, mic: ECHO, agent: AUDIO, state: 'speaking' },
      { ms: 3000, state: 'listening' },
      { ms: 500, agent: AUDIO, state: 'speaking' }, // e.g. an idle nudge after a typed answer
    ]);
    expect(gaps).toEqual([]);
  });

  it('gives a short gap, not none, when the candidate is still talking as the reply starts', () => {
    const gaps = run([
      { ms: 500, agent: AUDIO, state: 'speaking' },
      { ms: 500, state: 'listening' },
      { ms: 1500, mic: SOFT, state: 'thinking' },
      // The reply starts in the same sample as more mic sound.
      { ms: 400, mic: SOFT, agent: AUDIO, state: 'speaking' },
    ]);
    expect(gaps).toEqual([20]);
  });

  it('counts a short one-word answer', () => {
    const gaps = run([
      { ms: 500, agent: AUDIO, state: 'speaking' },
      { ms: 500, state: 'listening' },
      { ms: 200, mic: SOFT, state: 'listening' },
      { ms: 1000, state: 'thinking' },
      { ms: 300, agent: AUDIO, state: 'speaking' },
    ]);
    expect(gaps).toHaveLength(1);
  });

  it('does not count a pause inside one reply as a new reply', () => {
    const gaps = run([
      { ms: 500, state: 'listening' },
      { ms: 800, mic: SOFT, state: 'listening' },
      { ms: 1000, state: 'thinking' },
      { ms: 1500, agent: AUDIO, state: 'speaking' },
      // A sentence pause with a backchannel from the candidate.
      { ms: 400, mic: SOFT, state: 'speaking' },
      { ms: 600, state: 'speaking' },
      { ms: 1500, agent: AUDIO, state: 'speaking' },
    ]);
    expect(gaps).toHaveLength(1);
  });

  it('without the agent state, falls back to the quiet-spell rule', () => {
    const gaps = run([
      { ms: 500, agent: AUDIO },
      { ms: 300 },
      { ms: 800, mic: SOFT },
      { ms: 900 },
      { ms: 500, agent: AUDIO },
    ]);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toBeGreaterThanOrEqual(900);
  });

  it('ignores gaps over maxGapMs and replies with no speech before them', () => {
    expect(
      run([
        { ms: 500, agent: AUDIO, state: 'speaking' },
        { ms: 800, mic: SOFT, state: 'listening' },
        { ms: 9000, state: 'listening' },
        { ms: 500, agent: AUDIO, state: 'speaking' },
      ]),
    ).toEqual([]);
  });
});
