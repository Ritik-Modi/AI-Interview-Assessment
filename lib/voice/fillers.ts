// =====================================================================
// fillers.ts — Hindi fillers and backchannels in an English interview (D9).
//
// Candidates answer in English but say "haan", "acha", "matlab" or
// "ek second" while thinking or while the interviewer talks. STT (Scribe,
// language pinned to English) still writes those in Devanagari. Jobs here,
// all pure:
//
//   • normalizeTranscript: Devanagari words → Latin ("अच्छा" → "acha"), so
//     the transcript, the captions and the interviewer model see one script.
//     Words in any other script are dropped: Scribe writes a short "hmm" or
//     an echo of the interviewer as Arabic ("طيب.", "نعم.") when it guesses
//     the language, and those are never something the candidate said.
//   • classifyUtterance: what a piece of speech is.
//   • turnAction: what the worker does with it.
//       - While the AI speaks, only real speech counts: a backchannel
//         ("hmm", "haan", "okay") or filler is ignored, so the AI keeps
//         talking (barge-in also needs two real words).
//       - While the AI listens, a backchannel or filler on its own is never a
//         complete answer: it is held and put in front of the candidate's next
//         real words ("Mm-hmm. So we embedded…"). See agent/speech-filter.ts
//         for when a held "okay" or "yes" is let through as a short answer.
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
  // Scribe writes a short "hmm" as "हम" ("we"); on its own it is the filler.
  हम: 'hmm',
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

/** A word with a letter that is neither Latin nor Devanagari (Arabic, Cyrillic, CJK…). */
const FOREIGN_WORD = /\S*(?:(?=\p{L})[^\p{Script=Latin}\p{Script=Devanagari}])\S*/gu;

/** True if the text has letters in a script other than Latin or Devanagari. */
export function hasForeignScript(text: string): boolean {
  return new RegExp(FOREIGN_WORD.source, 'u').test(text);
}

/** Devanagari words to Latin, words in other scripts dropped; plain English unchanged. */
export function normalizeTranscript(text: string): string {
  if (hasForeignScript(text)) {
    text = text.replace(FOREIGN_WORD, ' ').replace(/\s+/g, ' ').trim();
  }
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
  // "hmm" as STT spells it: hm, hmm, hmmm, hmn, hum, ham(m), hamma.
  'hm',
  'hmn',
  'hum',
  'ham',
  'hama',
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
  // "mm-hmm" as STT spells it: mhm, mhmm, mmhmm, mm hmm, mm-hm, hmm-mm, m-hm.
  'mhm',
  'mm',
  'mm hm',
  'uh huh',
  'uhuh',
  'huh',
  'aha',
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

export type TurnAction =
  /** Real speech: on to turn-taking (and barge-in, if the AI is speaking). */
  | 'pass'
  /** A filler or backchannel while the AI listens: kept for the next real words. */
  | 'hold'
  /** Nothing the candidate said (empty, another script), or a backchannel over the AI. */
  | 'drop';

/**
 * What the worker does with this text. While the interviewer speaks only
 * real speech counts, so backchannels and fillers never stop it. While it
 * listens, a backchannel or filler alone is not an answer: it is held.
 */
export function turnAction(text: string, agentSpeaking: boolean): TurnAction {
  const kind = classifyUtterance(text);
  if (kind === 'speech') return 'pass';
  if (kind === 'empty' || agentSpeaking) return 'drop';
  return 'hold';
}
