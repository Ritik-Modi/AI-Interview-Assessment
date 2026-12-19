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

export function loadConfig() {
  return {
    elevenLabsKey: required('ELEVENLABS_API_KEY'),
    sttModel: process.env.ELEVENLABS_STT_LIVE_MODEL || 'scribe_v3_live',
    ttsModel: process.env.ELEVENLABS_TTS_MODEL || 'eleven_flash_v2_5',
    /** Empty = Scribe detects the language (what the T10 smoke test used). */
    sttLanguage: process.env.VOICE_STT_LANGUAGE?.trim() || undefined,
    /** "text" (default): LiveKit's multilingual text model. "audio": the local v1-mini audio model. */
    turnDetector: process.env.VOICE_TURN_DETECTOR === 'audio' ? 'audio' : 'text',
    /**
     * Silence after a complete-sounding sentence before the turn ends. Unset = LiveKit's default
     * (500 ms with the text detector, 300 ms with the audio one).
     */
    minEndpointingMs: optionalNum('VOICE_MIN_ENDPOINTING_MS'),
    /**
     * Longest wait when the turn detector thinks the candidate isn't done (mid-thought pauses).
     * Unset = LiveKit's default (3000 ms text, 2500 ms audio).
     */
    maxEndpointingMs: optionalNum('VOICE_MAX_ENDPOINTING_MS'),
    /**
     * "vad" (default): barge-in once STT has one real word, so backchannels never stop the AI.
     * "adaptive": LiveKit Cloud's audio barge-in model decides (faster; a paid cloud call).
     */
    interruptionMode: process.env.VOICE_INTERRUPTION_MODE === 'adaptive' ? 'adaptive' : 'vad',
    /** Speech needed before VAD counts it (barge-in also needs one real word). */
    minInterruptionMs: num('VOICE_MIN_INTERRUPTION_MS', 400),
    /** Play a cached filler if the reply has no audio this long after the turn ends. 0 = off. */
    fillerAfterMs: num('VOICE_FILLER_AFTER_MS', 700),
    /** Silero: silence (ms) that ends a speech segment. Unset = Silero's default (550 ms). */
    vadMinSilenceMs: optionalNum('VOICE_VAD_MIN_SILENCE_MS'),
    cacheDir:
      process.env.CACHE_DIRECTORY ||
      process.env.VOICE_CACHE_DIR ||
      path.join(os.tmpdir(), 'interviewai-voice'),
  };
}
