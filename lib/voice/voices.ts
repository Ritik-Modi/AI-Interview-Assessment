// Interviewer voices (D4): three Indian-English ElevenLabs library voices.
// The candidate picks one before a voice interview (T12); the key is saved
// on interviews.voice so a reconnect keeps the same voice. Voice ids are
// public library ids, not secrets.

export const VOICES = [
  {
    key: 'payal',
    name: 'Payal',
    description: 'Female, young and clear',
    elevenLabsId: 'zEoa2AiakhTnKPSlAhoX',
  },
  {
    key: 'tripti',
    name: 'Tripti',
    description: 'Female, calm',
    elevenLabsId: 'MwUMLXurEzSN7bIfIdXF',
  },
  { key: 'lohi', name: 'Lohi', description: 'Male, calm', elevenLabsId: 'gad8DmXGyu7hwftX9JqI' },
] as const;

export type Voice = (typeof VOICES)[number];

/** Spoken in each voice's preview clip (public/voices/<key>.mp3, pnpm voice:previews). */
export const PREVIEW_LINE =
  "Hi, I'm Alex, your AI interviewer. Let's start with a quick intro about you.";

/** URL of a voice's preview clip, served from public/. */
export function previewUrl(key: VoiceKey): string {
  return `/voices/${key}.mp3`;
}
export type VoiceKey = Voice['key'];

export const DEFAULT_VOICE: VoiceKey = 'payal';

export function isVoiceKey(value: unknown): value is VoiceKey {
  return typeof value === 'string' && VOICES.some((v) => v.key === value);
}

/** The saved voice, or the default when none (or an unknown one) is saved. */
export function voiceFor(key: string | null | undefined): Voice {
  return VOICES.find((v) => v.key === key) ?? VOICES.find((v) => v.key === DEFAULT_VOICE)!;
}

/**
 * The voice to use for a join. A request can pick or change the voice until
 * the interview has started; after that the saved voice wins, so a
 * reconnect sounds the same.
 */
export function chooseVoice(opts: {
  saved: string | null;
  requested: VoiceKey | undefined;
  started: boolean;
}): VoiceKey {
  if (opts.started && isVoiceKey(opts.saved)) return opts.saved;
  return opts.requested ?? voiceFor(opts.saved).key;
}
