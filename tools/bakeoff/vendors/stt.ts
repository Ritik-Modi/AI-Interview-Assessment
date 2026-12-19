// STT systems in the bake-off. A "system" is a vendor plus one config, so
// Sarvam in codemix mode and Sarvam in English mode are compared separately.
// Each has a batch call (whole file over HTTPS, for accuracy) and a streaming
// adapter (WebSocket, for latency). Every request parameter here was checked
// against the vendor's docs on 19 Dec 2026; see tools/bakeoff/README.md.

export type Vendor = 'sarvam' | 'deepgram' | 'elevenlabs' | 'mock';

export interface BatchResult {
  text: string;
  /** Request round trip for the whole file (not a latency metric). */
  ms: number;
}

/** One server message parsed into what the latency driver needs. */
export interface StreamEvent {
  /** Text that is final for its segment (accumulated into the transcript). */
  finalText?: string;
  /** True when this message answers our finalize/commit request. */
  answersFinalize?: boolean;
  partial?: string;
  error?: string;
  /** The server is ready for audio (Sarvam and ElevenLabs send a session start). */
  ready?: boolean;
}

export interface StreamAdapter {
  url: string;
  headers: Record<string, string>;
  /** Messages to send right after the socket opens. */
  onOpen(): (string | Buffer)[];
  /** Wraps one ~100 ms chunk of 16 kHz PCM. */
  audio(chunk: Buffer): string | Buffer;
  /** Sent at end of speech, with the next audio chunk if the vendor needs one. */
  finalize(nextChunk: Buffer): (string | Buffer)[];
  /** Sent after the final answer, before closing. */
  close(): (string | Buffer)[];
  parse(message: string): StreamEvent;
  /** Waits for a ready event before streaming audio. */
  waitForReady: boolean;
}

export interface SttSystem {
  id: string;
  vendor: Vendor;
  label: string;
  /** Environment variable that holds the API key; null for the mock. */
  keyEnv: string | null;
  /** List price per audio minute in USD, for the cost estimate only. */
  usdPerMin: number;
  /** Extra price factor when keyterms are sent (ElevenLabs charges +20%). */
  keytermSurcharge: number;
  batch(wav: Buffer, opts: CallOpts): Promise<BatchResult>;
  stream(opts: CallOpts): StreamAdapter;
}

export interface CallOpts {
  key: string;
  keyterms: string[];
  /** Mock only: the reference text it distorts. */
  reference?: string;
}

const env = (name: string, fallback: string) => process.env[name] || fallback;

async function postWithRetry(url: string, init: RequestInit, label: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, init);
    if (res.ok) return res;
    const retryable = res.status === 429 || res.status >= 500;
    const body = (await res.text()).slice(0, 500);
    if (!retryable || attempt >= 3) throw new Error(`${label} HTTP ${res.status}: ${body}`);
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
}

function wavBlob(wav: Buffer): Blob {
  return new Blob([new Uint8Array(wav)], { type: 'audio/wav' });
}

// --- Sarvam Saaras v4 ------------------------------------------------------

function sarvam(id: string, label: string, mode: string, restLanguage: string, wsLanguage: string): SttSystem {
  return {
    id,
    vendor: 'sarvam',
    label,
    keyEnv: 'SARVAM_API_KEY',
    usdPerMin: 0.49 / 86, // ₹0.49/min pay-as-you-go
    keytermSurcharge: 1,
    async batch(wav, { key, keyterms }) {
      const form = new FormData();
      form.append('file', wavBlob(wav), 'audio.wav');
      form.append('model', 'saaras:v4');
      form.append('mode', mode);
      form.append('language_code', restLanguage);
      if (keyterms.length) form.append('keyterms', JSON.stringify(keyterms.slice(0, 50)));
      const t0 = performance.now();
      const res = await postWithRetry('https://api.sarvam.ai/speech-to-text', {
        method: 'POST',
        headers: { 'api-subscription-key': key },
        body: form,
      }, id);
      const json = (await res.json()) as { transcript?: string };
      return { text: json.transcript ?? '', ms: performance.now() - t0 };
    },
    stream({ key, keyterms }) {
      const q = new URLSearchParams({
        language_code: wsLanguage,
        model: 'saaras:v4',
        mode,
        stream_type: 'fast',
        endpointing: 'manual',
        encoding: 'linear16',
        sample_rate: '16000',
      });
      if (keyterms.length) q.set('keyterms', JSON.stringify(keyterms.slice(0, 50)));
      return {
        url: `wss://api.sarvam.ai/speech-to-text-realtime/ws?${q}`,
        headers: { 'api-subscription-key': key },
        waitForReady: true,
        onOpen: () => [JSON.stringify({ event: 'speech_start' })],
        audio: (chunk) => JSON.stringify({ event: 'audio_input', audio: chunk.toString('base64') }),
        finalize: (next) => [
          JSON.stringify({ event: 'audio_input', audio: next.toString('base64') }),
          JSON.stringify({ event: 'speech_end' }),
        ],
        close: () => [JSON.stringify({ event: 'end' })],
        parse(message) {
          const m = JSON.parse(message) as { event?: string; text?: string; message?: string; code?: string };
          if (m.event === 'session.begin') return { ready: true };
          if (m.event === 'transcript.partial') return { partial: m.text ?? '' };
          if (m.event === 'transcript.final') return { finalText: m.text ?? '', answersFinalize: true };
          if (m.event === 'error') return { error: `${m.code}: ${m.message}` };
          return {};
        },
      };
    },
  };
}

// --- Deepgram Nova-3 -------------------------------------------------------

function deepgram(id: string, label: string, language: string): SttSystem {
  const model = env('DEEPGRAM_STT_MODEL', 'nova-3');
  return {
    id,
    vendor: 'deepgram',
    label,
    keyEnv: 'DEEPGRAM_API_KEY',
    usdPerMin: language === 'multi' ? 0.0058 : 0.0048,
    keytermSurcharge: 1,
    async batch(wav, { key, keyterms }) {
      const q = new URLSearchParams({ model, language, smart_format: 'true', punctuate: 'true' });
      for (const k of keyterms) q.append('keyterm', k);
      const t0 = performance.now();
      const res = await postWithRetry(`https://api.deepgram.com/v1/listen?${q}`, {
        method: 'POST',
        headers: { Authorization: `Token ${key}`, 'Content-Type': 'audio/wav' },
        body: new Uint8Array(wav),
      }, id);
      const json = (await res.json()) as { results?: { channels?: { alternatives?: { transcript?: string }[] }[] } };
      return { text: json.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '', ms: performance.now() - t0 };
    },
    stream({ key, keyterms }) {
      const q = new URLSearchParams({
        model,
        language,
        encoding: 'linear16',
        sample_rate: '16000',
        channels: '1',
        interim_results: 'true',
        smart_format: 'true',
        punctuate: 'true',
        // Turn ends come from our own VAD (as in the LiveKit worker), sent as Finalize.
        endpointing: 'false',
      });
      for (const k of keyterms) q.append('keyterm', k);
      return {
        url: `wss://api.deepgram.com/v1/listen?${q}`,
        headers: { Authorization: `Token ${key}` },
        waitForReady: false,
        onOpen: () => [],
        audio: (chunk) => chunk,
        finalize: (next) => [next, JSON.stringify({ type: 'Finalize' })],
        close: () => [JSON.stringify({ type: 'CloseStream' })],
        parse(message) {
          const m = JSON.parse(message) as {
            type?: string;
            is_final?: boolean;
            from_finalize?: boolean;
            channel?: { alternatives?: { transcript?: string }[] };
            description?: string;
            message?: string;
          };
          if (m.type === 'Results') {
            const text = m.channel?.alternatives?.[0]?.transcript ?? '';
            if (m.is_final) return { finalText: text, answersFinalize: m.from_finalize === true };
            return { partial: text };
          }
          if (m.type === 'Error') return { error: m.description ?? m.message ?? 'error' };
          return {};
        },
      };
    },
  };
}

// --- ElevenLabs Scribe -----------------------------------------------------

function elevenlabs(id: string, label: string): SttSystem {
  const batchModel = env('ELEVENLABS_STT_MODEL', 'scribe_v3');
  const liveModel = env('ELEVENLABS_STT_LIVE_MODEL', 'scribe_v3_live');
  return {
    id,
    vendor: 'elevenlabs',
    label,
    keyEnv: 'ELEVENLABS_API_KEY',
    usdPerMin: 0.0037,
    keytermSurcharge: 1.2,
    async batch(wav, { key, keyterms }) {
      const form = new FormData();
      form.append('file', wavBlob(wav), 'audio.wav');
      form.append('model_id', batchModel);
      form.append('tag_audio_events', 'false');
      for (const k of keyterms) form.append('keyterms', k);
      const t0 = performance.now();
      const res = await postWithRetry('https://api.elevenlabs.io/v1/speech-to-text', {
        method: 'POST',
        headers: { 'xi-api-key': key },
        body: form,
      }, id);
      const json = (await res.json()) as { text?: string };
      return { text: json.text ?? '', ms: performance.now() - t0 };
    },
    stream({ key, keyterms }) {
      const q = new URLSearchParams({
        model_id: liveModel,
        audio_format: 'pcm_16000',
        commit_strategy: 'manual',
      });
      for (const k of keyterms) q.append('keyterms', k);
      const chunk = (c: Buffer, commit: boolean) =>
        JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: c.toString('base64'), commit, sample_rate: 16000 });
      return {
        url: `wss://api.elevenlabs.io/v1/speech-to-text/realtime?${q}`,
        headers: { 'xi-api-key': key },
        waitForReady: true,
        onOpen: () => [],
        audio: (c) => chunk(c, false),
        finalize: (next) => [chunk(next, true)],
        close: () => [],
        parse(message) {
          const m = JSON.parse(message) as { message_type?: string; text?: string; error?: string; message?: string };
          if (m.message_type === 'session_started') return { ready: true };
          if (m.message_type === 'partial_transcript') return { partial: m.text ?? '' };
          if (m.message_type === 'committed_transcript' || m.message_type === 'committed_transcript_with_timestamps') {
            return { finalText: m.text ?? '', answersFinalize: true };
          }
          if (m.message_type && /error/i.test(m.message_type)) return { error: `${m.message_type}: ${m.error ?? m.message ?? ''}` };
          return {};
        },
      };
    },
  };
}

// --- Mock (no network) -----------------------------------------------------

/** Deterministic pseudo-random in [0, 1) from a string. */
function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** Drops or garbles about one word in eight, so the report has something to show. */
export function mockTranscript(reference: string, seed: string): string {
  return reference
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => {
      const r = hash01(`${seed}:${i}:${w}`);
      if (r < 0.06) return '';
      if (r < 0.12) return w.slice(0, Math.max(1, w.length - 2));
      return w;
    })
    .filter(Boolean)
    .join(' ');
}

function mock(id: string, delayMs: number): SttSystem {
  return {
    id,
    vendor: 'mock',
    label: `Mock (${id})`,
    keyEnv: null,
    usdPerMin: 0,
    keytermSurcharge: 1,
    async batch(_wav, { reference }) {
      await new Promise((r) => setTimeout(r, 5));
      return { text: mockTranscript(reference ?? '', id), ms: 5 };
    },
    stream({ reference }) {
      // Not a real socket: run-latency.ts treats vendor "mock" in-process.
      return {
        url: `mock://${id}?delay=${delayMs}`,
        headers: {},
        waitForReady: false,
        onOpen: () => [],
        audio: (c) => c,
        finalize: () => [],
        close: () => [],
        parse: () => ({ finalText: mockTranscript(reference ?? '', id), answersFinalize: true }),
      };
    },
  };
}

export const SYSTEMS: SttSystem[] = [
  sarvam('sarvam', 'Sarvam Saaras v4 (hi-IN, codemix)', 'codemix', 'hi-IN', 'hi-IN'),
  sarvam('sarvam-auto', 'Sarvam Saaras v4 (auto language, codemix)', 'codemix', 'unknown', 'auto'),
  sarvam('sarvam-en', 'Sarvam Saaras v4 (en-IN, transcribe)', 'transcribe', 'en-IN', 'en-IN'),
  sarvam('sarvam-translit', 'Sarvam Saaras v4 (hi-IN, translit)', 'translit', 'hi-IN', 'hi-IN'),
  deepgram('deepgram', 'Deepgram Nova-3 (multi)', 'multi'),
  deepgram('deepgram-en', 'Deepgram Nova-3 (en-IN)', 'en-IN'),
  elevenlabs('elevenlabs', 'ElevenLabs Scribe v3 (auto language)'),
  mock('mock-a', 300),
  mock('mock-b', 600),
];

export const DEFAULT_SYSTEMS = ['sarvam', 'deepgram', 'deepgram-en', 'elevenlabs'];

export function systemById(id: string): SttSystem | undefined {
  return SYSTEMS.find((s) => s.id === id);
}
