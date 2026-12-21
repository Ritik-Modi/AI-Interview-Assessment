// Worker settings from the environment. Everything has a default except
// the keys; turn-taking numbers are the plan's starting points (§7.1,
// §10.2) and are meant to be tuned on real recordings.

import os from 'node:os';
import path from 'node:path';

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a non-negative number`);
  return n;
}

function optionalNum(name: string): number | null {
  const raw = process.env[name];
  return raw === undefined || raw.trim() === '' ? null : num(name, 0);
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set (see .env.example)`);
  return value;
}

export type AgentConfig = ReturnType<typeof loadConfig>;

/** Unset or empty = "en"; "auto" = let Scribe detect it. */
function sttLanguage(raw: string | undefined): string | undefined {
  const value = raw?.trim().toLowerCase();
  if (!value) return 'en';
  return value === 'auto' ? undefined : value;
}

export function loadConfig() {
  const interruptionMode: 'vad' | 'adaptive' =
    process.env.VOICE_INTERRUPTION_MODE === 'adaptive' ? 'adaptive' : 'vad';
  return {
    elevenLabsKey: required('ELEVENLABS_API_KEY'),
    sttModel: process.env.ELEVENLABS_STT_LIVE_MODEL || 'scribe_v3_live',
    ttsModel: process.env.ELEVENLABS_TTS_MODEL || 'eleven_flash_v2_5',
    /**
     * Scribe's language. Default "en": with auto-detect, short sounds ("hmm", "okay") and echo
     * of the interviewer came back as Arabic ("طيب.", "نعم."). Hindi words are still written in
     * Devanagari with "en" (lib/voice/fillers.ts turns them into Latin). "auto" = detect.
     */
    sttLanguage: sttLanguage(process.env.VOICE_STT_LANGUAGE),
    /** "text" (default): LiveKit's multilingual text model. "audio": the local v1-mini audio model. */
    turnDetector: process.env.VOICE_TURN_DETECTOR === 'audio' ? 'audio' : 'text',
    /**
     * Silence after a complete-sounding sentence before the turn ends. LiveKit's 500 ms split
     * intros ("my name is Ritik." … "and I am from Jaipur") into separate turns; 1100 ms also
     * covers the STT final, which lands about 0.9 s after speech ends.
     */
    minEndpointingMs: num('VOICE_MIN_ENDPOINTING_MS', 1100),
    /**
     * Longest wait when the turn detector thinks the candidate isn't done (mid-thought pauses).
     * Unset = LiveKit's default (3000 ms text, 2500 ms audio).
     */
    maxEndpointingMs: optionalNum('VOICE_MAX_ENDPOINTING_MS'),
    /**
     * "vad" (default): barge-in once STT has two real words, so backchannels never stop the AI.
     * "adaptive": LiveKit Cloud's audio barge-in model decides (faster; a paid cloud call).
     */
    interruptionMode,
    /** Speech needed before VAD counts it as a barge-in. */
    minInterruptionMs: num('VOICE_MIN_INTERRUPTION_MS', interruptionMode === 'vad' ? 600 : 400),
    /**
     * Real words (after the backchannel filter) STT must have before a barge-in ("vad" mode).
     * One was enough for a misheard sound or echo to pause the AI for up to 2 s.
     */
    minInterruptionWords: num('VOICE_MIN_INTERRUPTION_WORDS', 2),
    /**
     * A lone "okay" or "yes" while the AI listens is held for the candidate's next words; if
     * none come this long after they stop, it goes through as a short answer. Thinking fillers
     * ("umm") alone are never sent.
     */
    backchannelReleaseMs: num('VOICE_BACKCHANNEL_RELEASE_MS', 2500),
    /**
     * Play a cached filler if the reply has no audio this long after the turn ends. 0 = off.
     * Reply audio is normally ready 0.65–1.15 s after the turn ends, so 1500 ms only covers the
     * slow ones.
     */
    fillerAfterMs: num('VOICE_FILLER_AFTER_MS', 1500),
    /** Silero: silence (ms) that ends a speech segment. Unset = Silero's default (550 ms). */
    vadMinSilenceMs: optionalNum('VOICE_VAD_MIN_SILENCE_MS'),
    cacheDir:
      process.env.CACHE_DIRECTORY ||
      process.env.VOICE_CACHE_DIR ||
      path.join(os.tmpdir(), 'interviewai-voice'),
  };
}
