import { describe, expect, it } from 'vitest';
import { decodeWav, encodeWav } from './lib/wav';
import { fixWavSizes } from './run-tts';

describe('fixWavSizes', () => {
  it('replaces the unknown-length sizes of a streamed WAV', () => {
    const wav = encodeWav({ sampleRate: 48000, samples: new Int16Array([1, 2, 3, 4]) });
    wav.writeUInt32LE(0xffffffff, 4);
    wav.writeUInt32LE(0xffffffff, 40);
    const fixed = fixWavSizes(wav);
    expect(fixed.readUInt32LE(4)).toBe(wav.length - 8);
    expect(fixed.readUInt32LE(40)).toBe(8);
    expect([...decodeWav(fixed).samples]).toEqual([1, 2, 3, 4]);
  });
});
