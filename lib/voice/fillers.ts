// =====================================================================
// fillers.ts — Hindi fillers and backchannels in an English interview (D9).
//
// Candidates answer in English but say "haan", "acha", "matlab" or
// "ek second" while thinking or while the interviewer talks. STT (Scribe,
// auto language) writes those in Devanagari. Two jobs here, both pure:
//
//   • normalizeTranscript: Devanagari words → Latin ("अच्छा" → "acha"), so
//     the transcript, the captions and the interviewer model see one script.
//   • classifyUtterance: what a piece of speech is, so the worker can
//       - ignore a backchannel ("hmm", "haan", "okay") while the AI speaks,
//         instead of stopping mid-sentence (barge-in needs real words), and
//       - hold a thinking filler ("umm", "ek second") said on its own, so it
//         never ends the candidate's turn; it is prepended to their answer.
// =====================================================================

import { hasDevanagari, transliterate } from './translit';

/** Common words, spelled the way Indian English speakers write them. */
const DEVANAGARI_WORDS: Record<string, string> = {
  हाँ: 'haan',
  हां: 'haan',
  हाँजी: 'haanji',
  हांजी: 'haanji',
  जी: 'ji',
  हम्म: 'hmm',
  हम्म्: 'hmm',
  हम्मम: 'hmm',
  उम्म: 'umm',
  अं: 'um',
  अच्छा: 'acha',
  मतलब: 'matlab',
  एक: 'ek',
  सेकंड: 'second',
  सेकेंड: 'second',
  मिनट: 'minute',
  ठीक: 'theek',
  है: 'hai',
  हैं: 'hain',
  ओके: 'okay',
  ओह: 'oh',
  अरे: 'arey',
  यार: 'yaar',
  तो: 'toh',
  ना: 'na',
  नहीं: 'nahi',
  क्या: 'kya',
  बस: 'bas',
  सही: 'sahi',
  बिल्कुल: 'bilkul',
  शायद: 'shayad',
  वो: 'woh',
  ये: 'yeh',
  और: 'aur',
  लेकिन: 'lekin',
  मैं: 'main',
};

/** Devanagari words to Latin; everything else unchanged. */
export function normalizeTranscript(text: string): string {
  if (!hasDevanagari(text)) return text;
  return text
    .normalize('NFC')
    .replace(/[\u0900-\u097F]+/g, (w) => DEVANAGARI_WORDS[w] ?? transliterate(w))
    .replace(/।/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Collapses repeated letters, so "hmmm", "haaan", "okayyy" and "accha" land
 * on one key each ("hm", "han", "okay", "acha").
 */
function squash(word: string): string {
  return word.replace(/(.)\1+/g, '$1');
}

const phrases = (list: string[]) => list.map((p) => p.split(' ').map(squash));

/** Said while thinking. On their own they never end the candidate's turn. */
const THINKING = phrases([
  'hm',
  'um',
  'uh',
  'er',
  'erm',
  'ah',
  'acha',
  'achha',
  'achcha',
  'matlab',
  'ek second',
  'ek sec',
  'ek minute',
  'ek min',
  'one second',
  'one sec',
  'one minute',
  'just a second',
  'just a sec',
  'let me think',
  'let me see',
]);

/** Acknowledgements. While the interviewer speaks they mean "go on", not "stop". */
const ACKNOWLEDGEMENTS = phrases([
  'mhm',
  'mm',
  'uh huh',
  'han',
  'ha',
  'hanji',
  'ji',
  'ji han',
  'okay',
  'ok',
  'oh okay',
  'oh',
  'right',
  'all right',
  'alright',
  'yeah',
  'yes',
  'yep',
  'yup',
  'ya',
  'sure',
  'got it',
  'i see',
  'theek hai',
  'thik hai',
  'theek',
  'sahi',
  'correct',
  'true',
  'cool',
]);

/** Phrase lists sorted longest first, so "theek hai" wins over "theek". */
const byLength = (list: string[][]) => [...list].sort((a, b) => b.length - a.length);
const THINKING_SORTED = byLength(THINKING);
const BACKCHANNEL_SORTED = byLength([...THINKING, ...ACKNOWLEDGEMENTS]);

function words(text: string): string[] {
  return normalizeTranscript(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/[-']/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(squash);
}

/** True if every word belongs to one of the phrases (and there is at least one word). */
function coveredBy(tokens: string[], list: string[][]): boolean {
  if (!tokens.length) return false;
  let i = 0;
  outer: while (i < tokens.length) {
    for (const phrase of list) {
      if (phrase.every((w, k) => tokens[i + k] === w)) {
        i += phrase.length;
        continue outer;
      }
    }
    return false;
  }
  return true;
}

export type UtteranceKind =
  /** No words (silence, noise, punctuation only). */
  | 'empty'
  /** Only thinking fillers: "umm", "acha... ek second". */
  | 'thinking'
  /** Only acknowledgements (and fillers): "haan", "okay okay", "hmm right". */
  | 'backchannel'
  /** Anything with real content. */
  | 'speech';

export function classifyUtterance(text: string): UtteranceKind {
  const tokens = words(text);
  if (!tokens.length) return 'empty';
  if (coveredBy(tokens, THINKING_SORTED)) return 'thinking';
  if (coveredBy(tokens, BACKCHANNEL_SORTED)) return 'backchannel';
  return 'speech';
}

/**
 * Whether the worker should let this text through to turn-taking.
 * While the interviewer speaks only real speech counts (backchannels and
 * fillers are ignored, so the AI keeps talking). While it listens, a thinking
 * filler on its own is held; "haan" or "okay" is a real answer.
 */
export function shouldPassToTurnTaking(text: string, agentSpeaking: boolean): boolean {
  const kind = classifyUtterance(text);
  if (kind === 'empty' || kind === 'thinking') return false;
  if (kind === 'backchannel') return !agentSpeaking;
  return true;
}
