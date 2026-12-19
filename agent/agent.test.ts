import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stt, type tts } from '@livekit/agents';
import { AudioFrame } from '@livekit/rtc-node';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clipFrames, FILLER_LINES, FillerRotation, loadFillerClips } from './filler-audio';
import { filterSpeechEvent } from './speech-filter';

const T = stt.SpeechEventType;

function event(type: stt.SpeechEventType, text: string): stt.SpeechEvent {
  return {
    type,
    alternatives: [{ language: 'en' as never, text, startTime: 0, endTime: 1, confidence: 0.9 }],
  };
}

describe('filterSpeechEvent', () => {
  it('drops a backchannel while the interviewer speaks, so it is no barge-in', () => {
    expect(filterSpeechEvent(event(T.INTERIM_TRANSCRIPT, 'haan'), true)).toMatchObject({
      kind: 'drop',
      reason: 'backchannel',
      final: false,
    });
    expect(filterSpeechEvent(event(T.FINAL_TRANSCRIPT, 'हाँ हाँ'), true)).toMatchObject({
      kind: 'drop',
      reason: 'backchannel',
      final: true,
    });
  });

  it('passes real words through as a barge-in', () => {
    const out = filterSpeechEvent(event(T.INTERIM_TRANSCRIPT, 'wait, sorry'), true);
    expect(out.kind).toBe('pass');
  });

  it('never lets a thinking filler alone end the turn', () => {
    expect(filterSpeechEvent(event(T.FINAL_TRANSCRIPT, 'umm, ek second'), false)).toMatchObject({
      kind: 'drop',
      reason: 'thinking',
    });
  });

  it('writes Hindi fillers in Latin script in the transcript', () => {
    const out = filterSpeechEvent(event(T.FINAL_TRANSCRIPT, 'अच्छा, I used Redis'), false);
    expect(out.kind).toBe('pass');
    if (out.kind === 'pass') expect(out.event.alternatives?.[0].text).toBe('acha, I used Redis');
  });

  it('leaves non-text events alone', () => {
    const start: stt.SpeechEvent = { type: T.START_OF_SPEECH };
    expect(filterSpeechEvent(start, true)).toEqual({ kind: 'pass', event: start });
  });
});

describe('filler audio', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.map((d) => fs.rm(d, { recursive: true, force: true })));
  });

  function fakeTts() {
    const synthesize = vi.fn(() => ({
      collect: async () => new AudioFrame(new Int16Array(2205).fill(7), 22050, 1, 2205),
    }));
    return { synth: { synthesize } as unknown as tts.TTS, synthesize };
  }

  it('synthesizes each line once, then loads it from disk', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fillers-'));
    dirs.push(dir);
    const first = fakeTts();
    const clips = await loadFillerClips(first.synth, 'voice:model:22050', dir);
    expect(clips.map((c) => c.line)).toEqual([...FILLER_LINES]);
    expect(first.synthesize).toHaveBeenCalledTimes(FILLER_LINES.length);

    const second = fakeTts();
    const again = await loadFillerClips(second.synth, 'voice:model:22050', dir);
    expect(second.synthesize).not.toHaveBeenCalled();
    expect(again[0]).toMatchObject({ sampleRate: 22050, channels: 1 });
    expect(Array.from(again[0].data.slice(0, 3))).toEqual([7, 7, 7]);

    // A different voice or model is a different cache entry.
    const third = fakeTts();
    await loadFillerClips(third.synth, 'other-voice:model:22050', dir);
    expect(third.synthesize).toHaveBeenCalledTimes(FILLER_LINES.length);
  });

  it('skips a line that fails to synthesize', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fillers-'));
    dirs.push(dir);
    const synth = {
      synthesize: () => ({
        collect: async () => {
          throw new Error('quota');
        },
      }),
    } as unknown as tts.TTS;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await loadFillerClips(synth, 'k', dir)).toEqual([]);
  });

  it('cuts a clip into 20 ms frames', () => {
    const clip = { line: 'Hmm.', sampleRate: 22050, channels: 1, data: new Int16Array(1000) };
    const frames = clipFrames(clip);
    expect(frames[0].samplesPerChannel).toBe(441);
    expect(frames.reduce((n, f) => n + f.samplesPerChannel, 0)).toBe(1000);
  });

  it('rotates without repeating the same filler twice in a row', () => {
    const clip = (line: string) => ({
      line,
      sampleRate: 16000,
      channels: 1,
      data: new Int16Array(1),
    });
    const r = new FillerRotation([]);
    expect(r.next()).toBeNull();
    r.set([clip('a'), clip('b'), clip('c')]);
    const seen = [r.next(), r.next(), r.next(), r.next()].map((c) => c?.line);
    expect(seen).toEqual(['a', 'b', 'c', 'a']);
  });
});

describe('claimWarmUp', () => {
  it('lets one caller warm a voice per window', async () => {
    const { claimWarmUp } = await import('./filler-audio');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'warm-'));
    expect(await claimWarmUp(dir, 'payal', 60_000)).toBe(true);
    expect(await claimWarmUp(dir, 'payal', 60_000)).toBe(false);
    expect(await claimWarmUp(dir, 'lohi', 60_000)).toBe(true);
    const old = new Date(Date.now() - 120_000);
    await fs.utimes(path.join(dir, 'warm-payal.stamp'), old, old);
    expect(await claimWarmUp(dir, 'payal', 60_000)).toBe(true);
    await fs.rm(dir, { recursive: true, force: true });
  });
});
