// =====================================================================
// main.ts — LiveKit voice agent worker for interviews (T11).
//
//   pnpm agent:download-files   turn-detector model files (once, about 470 MB)
//   pnpm agent:dev              local worker against LiveKit Cloud (dev mode)
//   node agent/dist/main.mjs start    production (see infra/agent/)
//
// The worker registers as "interviewer" for explicit dispatch: the app's
// /api/voice/token puts the interview id in the dispatch metadata, and the
// candidate's identity is their user id. Everything about the interview
// itself (phases, questions, transcript, idle rules) is the round engine in
// lib/interview; see interviewer.ts.
// =====================================================================

import { fileURLToPath } from 'node:url';
import {
  AutoSubscribe,
  cli,
  defineAgent,
  inference,
  ServerOptions,
  tokenize,
  voice,
  type JobContext,
  type JobProcess,
  type VAD,
} from '@livekit/agents';
import * as elevenlabs from '@livekit/agents-plugin-elevenlabs';
import * as livekit from '@livekit/agents-plugin-livekit';
import * as silero from '@livekit/agents-plugin-silero';
import { getInterview } from '@/lib/db/repo/interviews';
import {
  AGENT_NAME,
  ATTR_ENDED,
  ATTR_PHASE,
  parseDispatchMetadata,
  interviewIdFromRoom,
  RPC_REPEAT,
} from '@/lib/voice/room';
import { VOICES, voiceFor, type VoiceKey } from '@/lib/voice/voices';
import { loadConfig, type AgentConfig } from './config';
import { claimWarmUp, FillerRotation, loadFillerClips, type FillerClip } from './filler-audio';
import { InterviewerAgent, RoundEngineLLM } from './interviewer';

type ProcData = {
  vad: VAD;
  /** One TTS per voice, reused by the job so its connection is already warm. */
  tts: Map<VoiceKey, elevenlabs.TTS>;
  fillers: Map<VoiceKey, Promise<FillerClip[]>>;
};

function makeTts(cfg: AgentConfig, voiceId: string): elevenlabs.TTS {
  return new elevenlabs.TTS({
    apiKey: cfg.elevenLabsKey,
    voiceId,
    model: cfg.ttsModel,
    language: 'en',
    // Speak each sentence as soon as it is complete. The default merges spans
    // under 20 characters into the next one, which would hold back the short
    // first sentence ("Got it.") the prompt asks for.
    wordTokenizer: new tokenize.blingfire.SentenceTokenizer({
      minSentenceLength: 6,
      streamContextLength: 6,
    }),
  });
}

function errorText(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) return String(err.message);
  return String(err);
}

function log(event: string, extra: Record<string, unknown> = {}): void {
  // No transcript text or other candidate data in logs.
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...extra }));
}

export default defineAgent({
  prewarm: async (proc: JobProcess) => {
    const cfg = loadConfig();
    const data = proc.userData as unknown as ProcData;
    data.vad = await silero.VAD.load(
      cfg.vadMinSilenceMs === null ? {} : { minSilenceDuration: cfg.vadMinSilenceMs },
    );
    data.tts = new Map();
    data.fillers = new Map();
    const loaded = new Map<VoiceKey, (clips: FillerClip[]) => void>();
    for (const v of VOICES) {
      data.tts.set(v.key, makeTts(cfg, v.elevenLabsId));
      data.fillers.set(v.key, new Promise((resolve) => loaded.set(v.key, resolve)));
    }
    // One voice at a time: ElevenLabs caps concurrent requests per account,
    // and every job process runs this. Fillers come from the disk cache after
    // the first run. The first request to a library voice can take 13–16 s
    // (D4), so each voice also gets one short warm-up line, at most every
    // 10 minutes across all processes.
    void (async () => {
      for (const v of VOICES) {
        const synth = data.tts.get(v.key)!;
        const cacheKey = `${v.elevenLabsId}:${cfg.ttsModel}:${synth.sampleRate}`;
        loaded.get(v.key)!(await loadFillerClips(synth, cacheKey, cfg.cacheDir));
        if (await claimWarmUp(cfg.cacheDir, v.key, 10 * 60_000)) {
          await synth
            .synthesize('Okay.')
            .collect()
            .then(() => log('voice_warm', { voice: v.key }))
            .catch((err: Error) => log('voice_warm_failed', { voice: v.key, error: err.message }));
        }
      }
    })().catch((err: Error) => log('voice_prewarm_failed', { error: err.message }));
  },

  entry: async (ctx: JobContext) => {
    const cfg = loadConfig();
    const data = ctx.proc.userData as unknown as ProcData;
    const meta = parseDispatchMetadata(ctx.job.metadata);
    if (!meta) {
      log('job_rejected', { reason: 'no interview id in dispatch metadata' });
      return ctx.shutdown('bad dispatch metadata');
    }
    await ctx.connect(undefined, AutoSubscribe.AUDIO_ONLY);
    if (interviewIdFromRoom(ctx.room.name ?? '') !== meta.interviewId) {
      log('job_rejected', {
        reason: 'room does not match interview',
        interviewId: meta.interviewId,
      });
      return ctx.shutdown('room mismatch');
    }

    // The identity was set by our signed token: it is the candidate's user id.
    const participant = await ctx.waitForParticipant();
    const userId = participant.identity;
    const interview = await getInterview(userId, meta.interviewId);
    if (!interview || interview.status !== 'in_progress') {
      log('job_rejected', {
        reason: 'interview not found or not in progress',
        interviewId: meta.interviewId,
      });
      return ctx.shutdown('interview not available');
    }

    const voiceChoice = voiceFor(interview.voice);
    const fillers = new FillerRotation([]);
    void data.fillers.get(voiceChoice.key)?.then((clips) => fillers.set(clips));

    const vad = data.vad;
    const session = new voice.AgentSession({
      vad,
      stt: new elevenlabs.STT({
        apiKey: cfg.elevenLabsKey,
        model: cfg.sttModel,
        // Our VAD and turn detector decide when the turn ends; the STT
        // commits when the framework flushes it at that point (at VAD end,
        // or halfway through maxDelay when the turn detector expects more).
        // Measured: a manual commit returns the final in 340–400 ms; Scribe's
        // own VAD commit (0.5 s silence) took 670–880 ms after the audio
        // ended, so "vad" would be slower, and "turn_prediction" would let
        // Scribe end turns our detector is still waiting on.
        commitStrategy: 'manual',
        languageCode: cfg.sttLanguage,
        tagAudioEvents: false,
      }),
      llm: new RoundEngineLLM(),
      tts: data.tts.get(voiceChoice.key) ?? makeTts(cfg, voiceChoice.elevenLabsId),
      // The engine owns idle handling (20 s / 60 s / 3 min).
      userAwayTimeout: null,
      // Captions follow the TTS word timings (LiveKit's default, set here
      // because interviewer.ts shifts those timings past a filler clip).
      useTtsAlignedTranscript: true,
      turnHandling: {
        // Default: LiveKit's text turn detector (multilingual, lists Hindi). It
        // reads the words, so "the hardest part was…" plus a 1.5 s pause is
        // not the end of a turn. The local audio model (v1-mini) is faster
        // but jumped in on that pause in the smoke test (docs/NOTES.md).
        turnDetection:
          cfg.turnDetector === 'audio'
            ? new inference.TurnDetector({ version: 'v1-mini' })
            : new livekit.turnDetector.MultilingualModel(),
        endpointing: {
          minDelay: cfg.minEndpointingMs,
          ...(cfg.maxEndpointingMs !== null && { maxDelay: cfg.maxEndpointingMs }),
        },
        interruption:
          cfg.interruptionMode === 'adaptive'
            ? // LiveKit Cloud's barge-in model tells backchannels from interruptions on audio.
              { mode: 'adaptive', minDuration: cfg.minInterruptionMs, minWords: 0 }
            : // Barge-in needs real words (two by default); the STT filter removes
              // backchannels and other scripts first, so "hmm" or a misheard
              // echo never pauses the AI.
              {
                mode: 'vad',
                minDuration: cfg.minInterruptionMs,
                minWords: cfg.minInterruptionWords,
              },
        // Each reply is a database write in the engine, so never start one
        // before the turn is final.
        preemptiveGeneration: { enabled: false },
      },
    });

    const agent = new InterviewerAgent({
      userId,
      interviewId: interview.id,
      fillers,
      fillerAfterMs: cfg.fillerAfterMs,
      backchannelReleaseMs: cfg.backchannelReleaseMs,
      // After a network drop the candidate may already be talking to a new
      // worker in a new room; this one must not send idle prompts meanwhile.
      candidatePresent: () =>
        [...ctx.room.remoteParticipants.values()].some(
          (p) => p.identity === userId && p.trackPublications.size > 0,
        ),
      log: (msg, extra) => log('agent', { msg, interviewId: interview.id, ...extra }),
      onPhase: (kind) => {
        void ctx.room.localParticipant?.setAttributes({ [ATTR_PHASE]: kind }).catch(() => {});
      },
      onEnded: (reason, handle) => {
        log('interview_ended', { interviewId: interview.id, reason });
        void (async () => {
          await handle?.waitForPlayout().catch(() => {});
          await ctx.room.localParticipant?.setAttributes({ [ATTR_ENDED]: reason }).catch(() => {});
          // Give the client a moment to read the attribute before the room goes.
          await new Promise((r) => setTimeout(r, 1500));
          ctx.shutdown('interview ended');
        })();
      },
    });

    session.on(voice.AgentSessionEventTypes.UserStateChanged, (ev) =>
      agent.noteUserState(ev.oldState, ev.newState, ev.speechTimestamp ?? ev.createdAt),
    );
    session.on(voice.AgentSessionEventTypes.AgentStateChanged, (ev) =>
      agent.noteAgentState(ev.oldState, ev.newState),
    );
    session.on(voice.AgentSessionEventTypes.UserInputTranscribed, (ev) => {
      if (ev.isFinal) agent.noteFinalTranscript();
    });
    session.on(voice.AgentSessionEventTypes.SpeechCreated, (ev) =>
      agent.noteSpeechCreated(ev.speechHandle, ev.source),
    );
    session.on(voice.AgentSessionEventTypes.Error, (ev) =>
      log('session_error', { interviewId: interview.id, error: errorText(ev.error) }),
    );

    // "Repeat the question" on the session page. Only the candidate may call it.
    ctx.room.localParticipant?.registerRpcMethod(RPC_REPEAT, async (data) =>
      data.callerIdentity === userId ? agent.repeatLast() : 'nothing',
    );

    ctx.addShutdownCallback(async () => {
      agent.close();
      log('session_closed', {
        interviewId: interview.id,
        voice: voiceChoice.key,
        ...agent.counters,
      });
    });

    log('session_start', { interviewId: interview.id, voice: voiceChoice.key });
    await session.start({
      agent,
      room: ctx.room,
      inputOptions: {
        participantIdentity: userId,
        closeOnDisconnect: true,
        // A rejoin then creates a fresh room, which dispatches a fresh worker.
        deleteRoomOnClose: true,
      },
      // No audio, transcript or trace upload to LiveKit Cloud (DPDP: audio is opt-in only).
      record: false,
    });
  },
});

// Only when run directly: job processes import this file for its default export.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  cli.runApp(
    new ServerOptions({
      agent: fileURLToPath(import.meta.url),
      agentName: AGENT_NAME,
      // Health endpoint (port 8081 in production) stays on loopback.
      host: process.env.AGENT_HTTP_HOST || '127.0.0.1',
    }),
  );
}
