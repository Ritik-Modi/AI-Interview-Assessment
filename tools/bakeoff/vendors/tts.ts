// TTS systems for the listening test and the first-byte latency test:
// Sarvam Bulbul v4 Flash, ElevenLabs Flash v2.5 (lowest latency in the plan's
// §4 table, Indian-accent voices available) and Caramel-2 (open source, runs
// locally). All stream over HTTP, so first byte is comparable.

import { encodeWav } from '../lib/wav';

export interface TtsSystem {
  id: string;
  label: string;
  keyEnv: string | null;
  /** List price per 1,000 characters in INR, for the cost estimate. */
  inrPer1kChars: number;
  /** Returns the streaming response; the caller times the first chunk. */
  request(text: string, key: string): Promise<Response>;
  ext: 'mp3' | 'wav';
  /** Local models: resolves false when the model server is not running. */
  available?(): Promise<boolean>;
}

const env = (name: string, fallback: string) => process.env[name] || fallback;

const sarvam: TtsSystem = {
  id: 'sarvam-bulbul',
  label: 'Sarvam Bulbul v4 Flash',
  keyEnv: 'SARVAM_API_KEY',
  inrPer1kChars: 2,
  ext: 'mp3',
  request: (text, key) =>
    fetch('https://api.sarvam.ai/text-to-speech/stream', {
      method: 'POST',
      headers: { 'api-subscription-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        language_code: 'en-IN',
        model: 'bulbul:v4-flash',
        speaker: env('SARVAM_TTS_SPEAKER', 'aparna_en_edtech'),
        output_audio_codec: 'mp3',
      }),
    }),
};

const elevenlabs: TtsSystem = {
  id: 'elevenlabs-flash',
  label: 'ElevenLabs Flash v2.5',
  keyEnv: 'ELEVENLABS_API_KEY',
  inrPer1kChars: 3.4, // $40 per 1M characters
  ext: 'mp3',
  request: (text, key) => {
    const voice = process.env.ELEVENLABS_TTS_VOICE_ID;
    if (!voice) throw new Error('ELEVENLABS_TTS_VOICE_ID is not set: pick an Indian-English voice in the ElevenLabs voice library');
    return fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}/stream?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, model_id: env('ELEVENLABS_TTS_MODEL', 'eleven_flash_v2_5') }),
    });
  },
};

/**
 * Caramel-2 (Cloudy, Apache-2.0): open-source English TTS that runs on an
 * Apple Silicon Mac. Served by tools/bakeoff/caramel_server.py, which streams
 * 48 kHz WAV. Free per character, but it needs its own machine per few
 * concurrent sessions, and it is untested off macOS.
 */
const caramelUrl = () => env('CARAMEL_URL', 'http://127.0.0.1:5181');
const caramel: TtsSystem = {
  id: 'caramel-2',
  label: 'Caramel-2 (open source, local)',
  keyEnv: null,
  inrPer1kChars: 0,
  ext: 'wav',
  request: (text) =>
    fetch(`${caramelUrl()}/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice: env('CARAMEL_VOICE', 'caramel-2-female') }),
    }),
  available: () =>
    fetch(caramelUrl(), { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false),
};

/** Offline stand-in: a short tone, pitched per system, so the listening page can be tried without keys. */
function mockTts(id: string, hz: number): TtsSystem {
  return {
    id,
    label: `Mock tone ${hz} Hz`,
    keyEnv: null,
    inrPer1kChars: 0,
    ext: 'wav',
    request: async (text) => {
      const sec = Math.min(4, 0.5 + text.length / 40);
      const samples = new Int16Array(Math.round(16000 * sec));
      for (let i = 0; i < samples.length; i++) samples[i] = Math.round(4000 * Math.sin((2 * Math.PI * hz * i) / 16000));
      await new Promise((r) => setTimeout(r, 50 + (hz % 100)));
      return new Response(new Uint8Array(encodeWav({ sampleRate: 16000, samples })), { headers: { 'content-type': 'audio/wav' } });
    },
  };
}

export const TTS_SYSTEMS: TtsSystem[] = [sarvam, elevenlabs, caramel, mockTts('mock-tts-a', 440), mockTts('mock-tts-b', 523)];
export const DEFAULT_TTS = ['sarvam-bulbul', 'elevenlabs-flash', 'caramel-2'];

export function ttsById(id: string): TtsSystem | undefined {
  return TTS_SYSTEMS.find((s) => s.id === id);
}

/** Interviewer lines for the listening test: tech terms, numbers, a Hinglish nudge. */
export const TTS_LINES: { id: string; text: string }[] = [
  { id: 't01', text: "Hi, I'm your interviewer today. We'll spend about twenty minutes on your projects and a couple of CS basics." },
  { id: 't02', text: 'Let’s start with your resume. Walk me through the project you are proudest of.' },
  { id: 't03', text: 'You said you used a HashMap. What is the time complexity of a lookup in the worst case?' },
  { id: 't04', text: 'Okay. And if n goes up to ten to the power five, will an O of n squared solution pass?' },
  { id: 't05', text: 'How does useEffect decide when to run again in React?' },
  { id: 't06', text: 'Can you explain the difference between a mutex and a semaphore?' },
  { id: 't07', text: 'Why did you pick MongoDB over PostgreSQL for this project?' },
  { id: 't08', text: 'Take your time. You can answer in Hinglish if that is easier.' },
  { id: 't09', text: "That's a good start. What happens to your JWT when the user logs out?" },
  { id: 't10', text: "Great, that's all from my side. Your report will be ready in about two minutes." },
];
