import { describe, expect, it } from 'vitest';
import { finishCaption, latestLine, upsertCaption, type CaptionLine } from './captions';
import { HeardGapMeter, rmsOfBytes } from './heard-gap';

describe('captions', () => {
  it('adds segments in order and replaces a segment the next stream updates', () => {
    let lines: CaptionLine[] = [];
    lines = upsertCaption(lines, { id: 'a', speaker: 'ai', text: 'Hi there.', final: false });
    lines = upsertCaption(lines, { id: 'u1', speaker: 'you', text: 'hello', final: false });
    lines = upsertCaption(lines, { id: 'u1', speaker: 'you', text: 'hello  I am', final: true });
    expect(lines).toEqual([
      { id: 'a', speaker: 'ai', text: 'Hi there.', final: false },
      { id: 'u1', speaker: 'you', text: 'hello I am', final: true },
    ]);
    expect(finishCaption(lines, 'a')[0].final).toBe(true);
    expect(latestLine(lines, 'you')?.text).toBe('hello I am');
    expect(latestLine([], 'ai')).toBeNull();
  });

  it('drops empty segments, and a segment that becomes empty', () => {
    let lines = upsertCaption([], { id: 'x', speaker: 'you', text: '  ', final: false });
    expect(lines).toEqual([]);
    lines = upsertCaption(lines, { id: 'x', speaker: 'you', text: 'umm', final: false });
    expect(upsertCaption(lines, { id: 'x', speaker: 'you', text: '', final: true })).toEqual([]);
  });
});

describe('HeardGapMeter', () => {
  /** Feeds 20 ms samples: `[ms, mic, agent]` spans. Returns the gaps reported. */
  function run(spans: [number, number, number][]): number[] {
    const m = new HeardGapMeter();
    const gaps: number[] = [];
    let t = 0;
    for (const [ms, mic, agent] of spans) {
      for (let end = t + ms; t < end; t += 20) {
        const g = m.sample(t, mic, agent);
        if (g !== null) gaps.push(g);
      }
    }
    return gaps;
  }

  it('measures from the end of the answer to the first interviewer audio', () => {
    // interviewer talks, 1 s quiet, candidate answers 2 s, 1.2 s gap, interviewer replies
    // (1220: the last loud sample is 20 ms before the answer's end)
    expect(
      run([
        [2000, 0, 0.2],
        [1000, 0, 0],
        [2000, 0.1, 0],
        [1200, 0, 0],
        [500, 0, 0.2],
      ]),
    ).toEqual([1220]);
  });

  it('ignores backchannels and echo while the interviewer talks', () => {
    expect(
      run([
        [1000, 0, 0.2],
        [400, 0.1, 0.2],
        [1000, 0, 0.2],
      ]),
    ).toEqual([]);
  });

  it('ignores a cough, and a reply that comes after the max gap', () => {
    expect(
      run([
        [500, 0, 0.2],
        [1000, 0, 0],
        [100, 0.1, 0],
        [1000, 0, 0],
        [300, 0, 0.2],
      ]),
    ).toEqual([]);
    expect(
      run([
        [500, 0, 0.2],
        [1000, 0, 0],
        [800, 0.1, 0],
        [20_000, 0, 0],
        [300, 0, 0.2],
      ]),
    ).toEqual([]);
  });

  it('a pause between interviewer sentences is not a new reply', () => {
    expect(
      run([
        [1000, 0, 0.2],
        [300, 0, 0],
        [1000, 0, 0.2],
      ]),
    ).toEqual([]);
  });

  it('rmsOfBytes: silence is 0, full swing is about 1', () => {
    expect(rmsOfBytes(new Uint8Array(64).fill(128))).toBe(0);
    const square = Uint8Array.from({ length: 64 }, (_, i) => (i % 2 ? 0 : 255));
    expect(rmsOfBytes(square)).toBeGreaterThan(0.99);
  });
});
