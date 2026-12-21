import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stt, type tts } from '@livekit/agents';
import { AudioFrame } from '@livekit/rtc-node';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clipFrames,
  clipSeconds,
  FILLER_LINES,
  FillerRotation,
  loadFillerClips,
  shiftTimedTranscripts,
} from './filler-audio';
import { filterSpeechEvent, SpeechGate } from './speech-filter';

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
      kind: 'hold',
      reason: 'thinking',
    });
  });

  it('drops Arabic guesses for short sounds, even while the interviewer listens', () => {
    for (const text of ['طيب.', 'نعم.', 'بعد']) {
      expect(filterSpeechEvent(event(T.INTERIM_TRANSCRIPT, text), true)).toMatchObject({
        kind: 'drop',
        reason: 'empty',
      });
      expect(filterSpeechEvent(event(T.FINAL_TRANSCRIPT, text), false)).toMatchObject({
        kind: 'drop',
        reason: 'empty',
      });
    }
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

describe('SpeechGate', () => {
  afterEach(() => vi.useRealTimers());

  function gate(busy = false) {
    const released: stt.SpeechEvent[] = [];
    const g = new SpeechGate({
      releaseAfterMs: 2500,
      busy: () => busy,
      release: (e) => released.push(e),
    });
    return { g, released, setBusy: (b: boolean) => (busy = b) };
  }
  const text = (e: stt.SpeechEvent) => e.alternatives?.[0].text;

  it('puts a held backchannel in front of the next real words', () => {
    // 7d18f811 turns 10–12: "Mm-hmm." was answered on its own, then the real answer came.
    vi.useFakeTimers();
    const { g, released } = gate();
    expect(g.push(event(T.FINAL_TRANSCRIPT, 'Mm-hmm.'), false).kind).toBe('hold');
    const interim = g.push(event(T.INTERIM_TRANSCRIPT, 'So we embedded'), false);
    expect(interim.kind === 'pass' && text(interim.event)).toBe('Mm-hmm. So we embedded');
    const out = g.push(event(T.FINAL_TRANSCRIPT, 'So we embedded the student records.'), false);
    expect(out.kind === 'pass' && text(out.event)).toBe(
      'Mm-hmm. So we embedded the student records.',
    );
    expect(g.heldText).toBeNull();
    vi.advanceTimersByTime(10_000);
    expect(released).toEqual([]);
  });

  it('lets a lone "okay" through as a short answer after the candidate stays quiet', () => {
    vi.useFakeTimers();
    const { g, released } = gate();
    g.push(event(T.FINAL_TRANSCRIPT, 'okay.'), false);
    vi.advanceTimersByTime(2499);
    expect(released).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(released.map((e) => [e.type, text(e)])).toEqual([[T.FINAL_TRANSCRIPT, 'okay.']]);
  });

  it('waits while the candidate speaks again, and restarts the wait when they stop', () => {
    vi.useFakeTimers();
    const { g, released } = gate();
    g.push(event(T.FINAL_TRANSCRIPT, 'haan'), false);
    vi.advanceTimersByTime(2000);
    g.userSpeaking(true);
    vi.advanceTimersByTime(5000);
    expect(released).toEqual([]);
    g.userSpeaking(false);
    vi.advanceTimersByTime(2500);
    expect(released.map(text)).toEqual(['haan']);
  });

  it('never sends a thinking filler on its own', () => {
    vi.useFakeTimers();
    const { g, released } = gate();
    g.push(event(T.FINAL_TRANSCRIPT, 'hamma.'), false);
    g.push(event(T.FINAL_TRANSCRIPT, 'umm'), false);
    vi.advanceTimersByTime(10_000);
    expect(released).toEqual([]);
    expect(g.heldText).toBe('hamma. umm');
  });

  it('forgets what it held once the interviewer speaks, and releases nothing while busy', () => {
    vi.useFakeTimers();
    const { g, released, setBusy } = gate();
    g.push(event(T.FINAL_TRANSCRIPT, 'okay'), false);
    setBusy(true);
    vi.advanceTimersByTime(3000);
    expect(released).toEqual([]);
    g.agentSpoke();
    expect(g.heldText).toBeNull();
  });

  it('holds nothing while the interviewer speaks', () => {
    const { g } = gate();
    expect(g.push(event(T.FINAL_TRANSCRIPT, 'Mm-hmm.'), true).kind).toBe('drop');
    expect(g.heldText).toBeNull();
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

  it('gives a clip its playing time', () => {
    expect(
      clipSeconds({ line: 'Hmm.', sampleRate: 22050, channels: 1, data: new Int16Array(11025) }),
    ).toBe(0.5);
    expect(
      clipSeconds({ line: 'Hmm.', sampleRate: 16000, channels: 2, data: new Int16Array(16000) }),
    ).toBe(0.5);
  });

  it("moves a reply frame's word timings past the filler, so captions wait for the reply", () => {
    const words = [
      { text: 'Got ', startTime: 0, endTime: 0.2 },
      { text: 'it.', startTime: 0.2, endTime: 0.45 },
    ];
    const frame = new AudioFrame(new Int16Array(441), 22050, 1, 441, {
      'lk.timed_transcripts': words,
    });
    shiftTimedTranscripts(frame, 0.6);
    expect(words.map((w) => [w.startTime, w.endTime])).toEqual([
      [0.6, 0.8],
      [0.8, 1.05],
    ]);
    const plain = new AudioFrame(new Int16Array(441), 22050, 1, 441);
    expect(() => shiftTimedTranscripts(plain, 0.6)).not.toThrow();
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
