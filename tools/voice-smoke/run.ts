// End-to-end smoke test of the voice worker without a browser: a fake
// candidate joins a real LiveKit room, speaks pre-rendered answers (macOS
// `say`, Indian English voice) and listens to the interviewer. Checks the
// greeting, a mid-thought pause, backchannels while the AI speaks, a
// barge-in, a typed answer, "repeat the question", the idle nudge, and the
// saved transcript and per-turn timings.
//
//   1. pnpm agent:dev          (in another terminal; needs .env.local)
//   2. pnpm voice:smoke [--yes]
//
// Uses the local dev database (refuses a remote one), LiveKit Cloud,
// ElevenLabs (a few hundred TTS characters, under a minute of STT) and the
// interview model. Prints the cost-relevant counts and asks for --yes.
// Creates a throwaway user and interview and deletes them at the end.
// Timings are from this Mac to LiveKit Cloud; they are not the M1 exit
// numbers (those need the Mumbai VM and a phone in Jaipur, T12).

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  AudioFrame,
  AudioSource,
  AudioStream,
  LocalAudioTrack,
  Room,
  RoomEvent,
  TrackKind,
  TrackPublishOptions,
  TrackSource,
  type RemoteTrack,
} from '@livekit/rtc-node';
import { createInterview, getTranscript, updateInterview } from '@/lib/db/repo/interviews';
import { deleteUser, upsertUser } from '@/lib/db/repo/users';
import { listVoiceTurnMetrics } from '@/lib/db/repo/voice';
import { closeDb } from '@/lib/db/client';
import { isLocalDatabaseUrl } from '@/lib/db/connection';
import { IDLE_LINES } from '@/lib/interview/round';
import { RPC_REPEAT } from '@/lib/voice/room';
import { percentile } from '@/lib/voice/timing';
import { createVoiceToken, liveKitConfig } from '@/lib/voice/token';
import { decodeWav, to16k } from '../bakeoff/lib/wav';

const RATE = 16000;
const FRAME = RATE / 100; // 10 ms
const LOUD_RMS = 300;

const LINES = {
  intro:
    'Hi. I am a final year computer science student from Jaipur, and I am preparing for software engineer roles.',
  // One utterance with a 1.5 s silence inside it, so the voice keeps mid-sentence intonation.
  pause:
    'I built a placement portal with Next.js and Postgres, and the hardest part was [[slnc 1500]] handling many students applying at the same moment.',
  backchannel: 'haan',
  answer:
    'We used a database transaction with a unique constraint, so a student could only apply once to each job.',
  bargeIn: 'Sorry, can you repeat the question please?',
  typed: 'I mostly worked on the backend APIs and the database schema.',
};

function render(text: string, dir: string, name: string): Int16Array {
  const aiff = path.join(dir, `${name}.aiff`);
  const wav = path.join(dir, `${name}.wav`);
  execFileSync('say', ['-v', 'Rishi', '-o', aiff, text]);
  execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEI16@${RATE}`, '-c', '1', aiff, wav]);
  return to16k(decodeWav(fs.readFileSync(wav))).samples;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The fake microphone: always sends 10 ms frames, speech when queued, silence otherwise. */
class Mic {
  private queue: { data: Int16Array; done?: () => void }[] = [];
  private running = true;
  constructor(private readonly source: AudioSource) {
    void this.pump();
  }

  private async pump() {
    const silence = new Int16Array(FRAME);
    while (this.running) {
      const item = this.queue.shift();
      await this.source.captureFrame(new AudioFrame(item?.data ?? silence, RATE, 1, FRAME));
      item?.done?.();
    }
  }

  /** Resolves when the last frame has been sent. */
  say(samples: Int16Array): Promise<number> {
    return new Promise((resolve) => {
      for (let i = 0; i < samples.length; i += FRAME) {
        const data = new Int16Array(FRAME);
        data.set(samples.subarray(i, i + FRAME));
        const last = i + FRAME >= samples.length;
        this.queue.push({ data, done: last ? () => resolve(Date.now()) : undefined });
      }
    });
  }

  silence(ms: number): Promise<number> {
    return this.say(new Int16Array(Math.round((RATE * ms) / 1000)));
  }

  stop() {
    this.running = false;
  }
}

/** Watches the interviewer's audio track for speech by frame energy. */
class Ear {
  lastLoudAt = 0;
  firstLoudAfter = new Map<number, (t: number) => void>();
  constructor(track: RemoteTrack) {
    void (async () => {
      const reader = new AudioStream(track, RATE, 1).getReader();
      for (;;) {
        const { value: frame, done } = await reader.read();
        if (done) break;
        let sum = 0;
        for (const s of frame.data) sum += s * s;
        if (Math.sqrt(sum / frame.data.length) > LOUD_RMS) {
          const now = Date.now();
          this.lastLoudAt = now;
          for (const [since, resolve] of this.firstLoudAfter) {
            if (now >= since) {
              this.firstLoudAfter.delete(since);
              resolve(now);
            }
          }
        }
      }
    })();
  }

  /** Time of the first loud frame at or after `since`, or null on timeout. */
  async loudAfter(since: number, timeoutMs: number): Promise<number | null> {
    if (this.lastLoudAt >= since) return this.lastLoudAt;
    return Promise.race([
      new Promise<number>((resolve) => this.firstLoudAfter.set(since, resolve)),
      sleep(timeoutMs).then(() => null),
    ]);
  }

  /** Waits until the interviewer has been quiet for `quietMs`. Returns when its audio stopped. */
  async quiet(quietMs: number, timeoutMs = 60_000): Promise<number> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (Date.now() - this.lastLoudAt >= quietMs) return this.lastLoudAt;
      await sleep(20);
    }
    throw new Error('the interviewer never went quiet');
  }

  speakingNow(windowMs = 150): boolean {
    return Date.now() - this.lastLoudAt < windowMs;
  }
}

async function main() {
  const yes = process.argv.includes('--yes');
  const dbUrl = process.env.DATABASE_URL ?? '';
  if (!isLocalDatabaseUrl(dbUrl))
    throw new Error('voice:smoke only runs against a local DATABASE_URL');
  const config = liveKitConfig();
  if (!config) throw new Error('LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET must be set');
  console.log(
    'This joins LiveKit Cloud, uses ElevenLabs STT (about a minute) and TTS (about 600 characters),\n' +
      'and about 6 interviewer model calls. Takes about 2 minutes. The worker must be running\n' +
      '(pnpm agent:dev).',
  );
  if (!yes) {
    console.log('Re-run with --yes to go ahead.');
    return;
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-smoke-'));
  const audio = Object.fromEntries(
    Object.entries(LINES)
      .filter(([k]) => k !== 'typed')
      .map(([k, text]) => [k, render(text, dir, k)]),
  ) as Record<Exclude<keyof typeof LINES, 'typed'>, Int16Array>;

  const userId = `voice_smoke_${Date.now()}`;
  await upsertUser({ id: userId, email: `${userId}@example.test`, full_name: 'Voice Smoke' });
  const interview = await createInterview({
    user_id: userId,
    type: 'technical_screen',
    role: 'swe',
  });
  await updateInterview(userId, interview.id, { voice: 'payal' });
  const checks: [string, boolean, string][] = [];
  const v2v: number[] = [];
  const room = new Room();
  let mic: Mic | null = null;

  try {
    const join = await createVoiceToken({ config, userId, interviewId: interview.id });
    const agentTrack = new Promise<RemoteTrack>((resolve) =>
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === TrackKind.KIND_AUDIO) resolve(track);
      }),
    );
    const attrs: Record<string, string> = {};
    room.on(RoomEvent.ParticipantAttributesChanged, (changed) => Object.assign(attrs, changed));
    await room.connect(join.serverUrl, join.token, { autoSubscribe: true, dynacast: false });
    const source = new AudioSource(RATE, 1, 100);
    const track = LocalAudioTrack.createAudioTrack('mic', source);
    await room.localParticipant!.publishTrack(
      track,
      new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE }),
    );
    mic = new Mic(source);
    const t0 = Date.now();
    const ear = new Ear(await agentTrack);
    console.log(`agent audio track after ${Date.now() - t0} ms`);

    // 1. Greeting.
    const greetAt = await ear.loudAfter(t0, 40_000);
    checks.push([
      'greeting plays',
      greetAt !== null,
      greetAt ? `${greetAt - t0} ms after join` : 'none',
    ]);
    await ear.quiet(1500);

    // 2. A normal answer: voice-to-voice gap.
    const end1 = await mic.say(audio.intro);
    const reply1 = await ear.loudAfter(end1, 15_000);
    if (reply1) v2v.push(reply1 - end1);
    checks.push([
      'reply to an answer',
      reply1 !== null,
      reply1 ? `${reply1 - end1} ms gap` : 'none',
    ]);
    await ear.quiet(1500);

    // 3. Mid-sentence pause of 1.5 s: the interviewer must not jump in.
    const pauseStartedAt = Date.now();
    const end2 = await mic.say(audio.pause);
    // Any interviewer audio before our sentence ends is a jump-in.
    const jumpedIn = ear.lastLoudAt > pauseStartedAt && ear.lastLoudAt < end2 + 300;
    checks.push([
      'no jump-in during a 1.5 s mid-sentence pause',
      !jumpedIn,
      jumpedIn ? 'spoke during the pause' : 'waited',
    ]);
    const reply2 = await ear.loudAfter(end2, 15_000);
    if (reply2) v2v.push(reply2 - end2);

    // 4. Backchannel 1 s into the reply: the interviewer keeps talking.
    let kept = false;
    if (reply2) {
      await sleep(1000);
      const bcEnd = await mic.say(audio.backchannel);
      await sleep(1200);
      kept = ear.lastLoudAt > bcEnd + 600;
    }
    checks.push([
      '"haan" does not stop the AI',
      kept,
      kept ? 'kept talking' : 'stopped or reply too short',
    ]);
    await ear.quiet(1500);

    // 5. Another answer, then barge in 1 s into the reply.
    const end3 = await mic.say(audio.answer);
    const reply3 = await ear.loudAfter(end3, 15_000);
    if (reply3) v2v.push(reply3 - end3);
    let stopMs: number | null = null;
    if (reply3) {
      await sleep(1000);
      // Barge in while audio is actually playing (not in the gap after a filler).
      const waitStart = Date.now();
      while (!ear.speakingNow(60) && Date.now() - waitStart < 3000) await sleep(10);
      const bargeStart = Date.now();
      const bargeEnd = mic.say(audio.bargeIn);
      // When did the interviewer's audio stop after we started talking?
      while (Date.now() - bargeStart < 4000) {
        if (!ear.speakingNow(250)) break;
        await sleep(10);
      }
      if (!ear.speakingNow(250)) stopMs = Math.max(0, ear.lastLoudAt - bargeStart);
      const endB = await bargeEnd;
      const replyB = await ear.loudAfter(endB, 15_000);
      if (replyB) v2v.push(replyB - endB);
      checks.push([
        'answers the barge-in',
        replyB !== null,
        replyB ? `${replyB - endB} ms gap` : 'none',
      ]);
    }
    checks.push([
      'barge-in stops TTS',
      stopMs !== null,
      stopMs === null ? 'kept talking' : `${stopMs} ms after the candidate started`,
    ]);
    // 6. A typed answer (T12's "type instead"): LiveKit's chat input.
    await ear.quiet(1500).catch(() => 0);
    const typedAt = Date.now();
    await room.localParticipant!.sendText(LINES.typed, { topic: 'lk.chat' });
    const typedReply = await ear.loudAfter(typedAt, 15_000);
    checks.push([
      'answers a typed message',
      typedReply !== null,
      typedReply ? `${typedReply - typedAt} ms` : 'none',
    ]);

    // 7. "Repeat the question" (T12): an RPC to the worker, which says the last line again.
    await ear.quiet(1500).catch(() => 0);
    const turnsBefore = (await getTranscript(userId, interview.id)).length;
    const agentIdentity = [...room.remoteParticipants.values()][0]?.identity ?? '';
    const repeatAt = Date.now();
    const repeat = await room
      .localParticipant!.performRpc({
        destinationIdentity: agentIdentity,
        method: RPC_REPEAT,
        payload: '',
      })
      .catch((err: Error) => `error: ${err.message}`);
    const repeated = repeat === 'ok' ? await ear.loudAfter(repeatAt, 10_000) : null;
    const turnsAfter = (await getTranscript(userId, interview.id)).length;
    checks.push([
      'repeat says the last line again, unsaved',
      repeated !== null && turnsAfter === turnsBefore,
      `${repeat}${repeated ? `, audio after ${repeated - repeatAt} ms` : ''}, ${turnsAfter - turnsBefore} new turns`,
    ]);

    // 8. Silence: the engine's 20 s nudge, triggered by VAD silence.
    const quietFrom = await ear.quiet(1500).catch(() => Date.now());
    const nudgeAt = await ear.loudAfter(quietFrom + 1000, 30_000);
    checks.push([
      'idle nudge after ~20 s of silence',
      nudgeAt !== null && nudgeAt - quietFrom >= 19_000,
      nudgeAt
        ? `${((nudgeAt - quietFrom) / 1000).toFixed(1)} s after the interviewer stopped`
        : 'none',
    ]);
    await ear.quiet(1500).catch(() => 0);
    await sleep(1500); // let the worker write the last turn's timings
    console.log('agent attributes:', attrs);
  } finally {
    mic?.stop();
    await room.disconnect().catch(() => {});
  }

  await sleep(1500);
  const transcript = await getTranscript(userId, interview.id);
  const metrics = await listVoiceTurnMetrics(userId, interview.id);
  console.log('\nTranscript:');
  for (const t of transcript) console.log(`  ${t.turn_index} ${t.speaker}: ${t.text}`);
  console.log('\nvoice_turn_metrics (ms after VAD end):');
  console.table(
    metrics.map((m) => ({
      turn: m.user_turn_index,
      stt: m.stt_final_ms,
      eot: m.end_of_turn_ms,
      llm: m.llm_first_token_ms,
      tts: m.tts_first_byte_ms,
      filler: m.filler_played,
      interrupted: m.interrupted,
    })),
  );
  const ttsFirst = metrics.map((m) => m.tts_first_byte_ms);
  console.log(
    `worker voice-to-voice (VAD end → TTS first byte): p50 ${percentile(ttsFirst, 50)} ms, p95 ${percentile(ttsFirst, 95)} ms`,
  );
  console.log(
    `heard here (end of our audio → interviewer audio): ${v2v.map((x) => `${x} ms`).join(', ')}`,
  );
  checks.push(['transcript saved', transcript.length >= 6, `${transcript.length} turns`]);
  const typedSaved = transcript.some((t) => t.speaker === 'user' && t.text === LINES.typed);
  checks.push(['typed answer saved', typedSaved, typedSaved ? 'saved' : 'missing']);
  const nudged = transcript.some((t) => t.speaker === 'ai' && t.text === IDLE_LINES.nudge);
  checks.push(['nudge saved as an AI turn', nudged, nudged ? 'saved' : 'missing']);
  checks.push(['timings saved per turn', metrics.length >= 3, `${metrics.length} rows`]);
  const interrupted = transcript.some((t) => t.speaker === 'ai' && /…$|interrupted/.test(t.text));
  checks.push([
    'barge-in trims the saved AI turn',
    interrupted,
    interrupted ? 'trimmed' : 'not trimmed',
  ]);

  console.log('\nChecks:');
  for (const [name, ok, detail] of checks)
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name} (${detail})`);

  await deleteUser(userId);
  fs.rmSync(dir, { recursive: true, force: true });
  await closeDb();
  // The LiveKit native client keeps the event loop alive after disconnect.
  process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  await closeDb().catch(() => {});
  process.exit(1);
});
