// 16-bit PCM WAV read/write and a simple energy detector for where speech
// starts and ends in a recording.

export interface Pcm {
  sampleRate: number;
  /** Mono 16-bit samples. */
  samples: Int16Array;
}

export function encodeWav({ sampleRate, samples }: Pcm): Buffer {
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(samples[i], 44 + i * 2);
  return buf;
}

/** Reads a mono or stereo 16-bit PCM WAV (stereo is averaged to mono). */
export function decodeWav(buf: Buffer): Pcm {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('not a WAV file');
  }
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bits = 0;
  let format = 0;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      format = buf.readUInt16LE(body);
      channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      bits = buf.readUInt16LE(body + 14);
    } else if (id === 'data') {
      if (format !== 1 || bits !== 16 || channels < 1) {
        throw new Error(`unsupported WAV: format ${format}, ${bits}-bit, ${channels} channels`);
      }
      const end = Math.min(buf.length, body + size);
      const frames = Math.floor((end - body) / (2 * channels));
      const samples = new Int16Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += buf.readInt16LE(body + (i * channels + c) * 2);
        samples[i] = Math.round(sum / channels);
      }
      return { sampleRate, samples };
    }
    offset = body + size + (size % 2);
  }
  throw new Error('WAV has no data chunk');
}

export function durationSec(pcm: Pcm): number {
  return pcm.samples.length / pcm.sampleRate;
}

export interface SpeechBounds {
  /** Seconds from the start of the file. */
  startSec: number;
  endSec: number;
}

/**
 * Finds the first and last 20 ms frame whose energy is well above the noise
 * floor (the 10th-percentile frame). Good enough for clean read speech; it is
 * only used to place "end of speech" for the latency test.
 */
export function speechBounds(pcm: Pcm, frameMs = 20): SpeechBounds | null {
  const frame = Math.max(1, Math.round((pcm.sampleRate * frameMs) / 1000));
  const energies: number[] = [];
  for (let i = 0; i + frame <= pcm.samples.length; i += frame) {
    let sum = 0;
    for (let j = i; j < i + frame; j++) sum += pcm.samples[j] * pcm.samples[j];
    energies.push(Math.sqrt(sum / frame));
  }
  if (energies.length === 0) return null;
  const sorted = [...energies].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.1)];
  const threshold = Math.max(floor * 4, 300); // 300 ≈ -40 dBFS
  const voiced = energies.map((e) => e > threshold);
  const first = voiced.indexOf(true);
  const last = voiced.lastIndexOf(true);
  if (first < 0) return null;
  return { startSec: (first * frame) / pcm.sampleRate, endSec: ((last + 1) * frame) / pcm.sampleRate };
}

/** Linear-interpolation resample to 16 kHz (recordings are already 16 kHz; this is a safety net). */
export function to16k(pcm: Pcm): Pcm {
  if (pcm.sampleRate === 16000) return pcm;
  const ratio = pcm.sampleRate / 16000;
  const out = new Int16Array(Math.floor(pcm.samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio;
    const a = Math.floor(x);
    const b = Math.min(a + 1, pcm.samples.length - 1);
    out[i] = Math.round(pcm.samples[a] + (pcm.samples[b] - pcm.samples[a]) * (x - a));
  }
  return { sampleRate: 16000, samples: out };
}

export function pcmBytes(pcm: Pcm): Buffer {
  return Buffer.from(pcm.samples.buffer, pcm.samples.byteOffset, pcm.samples.byteLength);
}
