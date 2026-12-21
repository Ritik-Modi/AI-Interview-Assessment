// Cached filler audio ("Hmm.", "Okay.") per interviewer voice. Played
// before a reply whose first audio is slow, so the line never goes quiet
// for long after the candidate stops. Synthesized once per voice and model
// with the same TTS settings as replies, then kept on disk, so a job
// process loads them in milliseconds instead of paying a TTS call.
//
// The filler plays inside the reply's audio stream, ahead of its first
// frame. LiveKit's caption sync starts when that stream starts playing and
// paces the words by the TTS word timings, so the reply's timings are moved
// back by the clip's length (shiftTimedTranscripts) and its first frame is
// held until the clip has nearly played: the captions then start with the
// reply's voice, not with the "Hmm."

import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { tts } from '@livekit/agents';
import { AudioFrame } from '@livekit/rtc-node';

/** Short, content-free sounds: they must not clash with the reply's own first words. */
export const FILLER_LINES = ['Hmm.', 'Okay.', 'Right.', 'Mm-hmm.'] as const;

export type FillerClip = { line: string; sampleRate: number; channels: number; data: Int16Array };

const HEADER_BYTES = 8;

function clipFile(dir: string, cacheKey: string, line: string): string {
  const hash = createHash('sha256').update(`${cacheKey}\n${line}`).digest('hex').slice(0, 16);
  return path.join(dir, `filler-${hash}.pcm`);
}

async function readClip(file: string, line: string): Promise<FillerClip | null> {
  try {
    const buf = await fs.readFile(file);
    if (buf.length <= HEADER_BYTES) return null;
    const sampleRate = buf.readUInt32LE(0);
    const channels = buf.readUInt32LE(4);
    const pcm = buf.subarray(HEADER_BYTES);
    const data = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
    return { line, sampleRate, channels, data };
  } catch {
    return null;
  }
}

async function writeClip(file: string, clip: FillerClip): Promise<void> {
  const header = Buffer.alloc(HEADER_BYTES);
  header.writeUInt32LE(clip.sampleRate, 0);
  header.writeUInt32LE(clip.channels, 4);
  const body = Buffer.from(clip.data.buffer, clip.data.byteOffset, clip.data.byteLength);
  await fs.mkdir(path.dirname(file), { recursive: true });
  // Write then rename, so two job processes never read a half-written file.
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, Buffer.concat([header, body]));
  await fs.rename(tmp, file);
}

/**
 * The filler clips for one voice, from the disk cache or synthesized now.
 * `cacheKey` must change whenever the voice, model or audio format does.
 * A line that fails to synthesize is skipped; no fillers is fine.
 */
export async function loadFillerClips(
  synth: tts.TTS,
  cacheKey: string,
  dir: string,
): Promise<FillerClip[]> {
  const clips: FillerClip[] = [];
  for (const line of FILLER_LINES) {
    const file = clipFile(dir, cacheKey, line);
    let clip = await readClip(file, line);
    if (!clip) {
      try {
        const frame = await synth.synthesize(line).collect();
        clip = { line, sampleRate: frame.sampleRate, channels: frame.channels, data: frame.data };
        await writeClip(file, clip);
      } catch (err) {
        console.warn('[agent] filler synthesis failed', line, (err as Error).message);
        continue;
      }
    }
    clips.push(clip);
  }
  return clips;
}

/** Splits a clip into 20 ms frames (fresh objects every call). */
export function clipFrames(clip: FillerClip, frameMs = 20): AudioFrame[] {
  const perFrame = Math.max(1, Math.round((clip.sampleRate * frameMs) / 1000)) * clip.channels;
  const frames: AudioFrame[] = [];
  for (let i = 0; i < clip.data.length; i += perFrame) {
    const data = clip.data.slice(i, i + perFrame);
    frames.push(new AudioFrame(data, clip.sampleRate, clip.channels, data.length / clip.channels));
  }
  return frames;
}

/** Playing time of a clip, in seconds. */
export function clipSeconds(clip: FillerClip): number {
  return clip.data.length / clip.channels / clip.sampleRate;
}

/** Where LiveKit's TTS output puts the word timings of a frame (USERDATA_TIMED_TRANSCRIPT). */
const TIMED_TRANSCRIPTS = 'lk.timed_transcripts';

type TimedWord = { startTime?: number; endTime?: number };

/**
 * Moves the word timings carried by a reply frame `seconds` later, so caption
 * sync counts the filler played in front of the reply. In place.
 */
export function shiftTimedTranscripts(frame: AudioFrame, seconds: number): void {
  const words = frame.userdata[TIMED_TRANSCRIPTS];
  if (!Array.isArray(words) || seconds <= 0) return;
  for (const w of words as TimedWord[]) {
    if (typeof w.startTime === 'number') w.startTime += seconds;
    if (typeof w.endTime === 'number') w.endTime += seconds;
  }
}

/** Cycles through the clips, never the same one twice in a row. */
export class FillerRotation {
  private index = -1;
  constructor(private clips: FillerClip[]) {}

  /** Swap in the clips once they have loaded (the job starts without waiting for them). */
  set(clips: FillerClip[]): void {
    this.clips = clips;
    this.index = -1;
  }

  get size(): number {
    return this.clips.length;
  }

  next(): FillerClip | null {
    if (!this.clips.length) return null;
    this.index = (this.index + 1) % this.clips.length;
    return this.clips[this.index];
  }
}

/**
 * True for the one process that should warm a voice now: none has in the
 * last `everyMs`. Several job processes start together, so this keeps them
 * from all calling TTS at once. Best effort (two can win a close race).
 */
export async function claimWarmUp(
  dir: string,
  voiceKey: string,
  everyMs: number,
): Promise<boolean> {
  const file = path.join(dir, `warm-${voiceKey}.stamp`);
  try {
    const { mtimeMs } = await fs.stat(file);
    if (Date.now() - mtimeMs < everyMs) return false;
  } catch {
    // No stamp yet.
  }
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(file, String(process.pid));
  return true;
}
