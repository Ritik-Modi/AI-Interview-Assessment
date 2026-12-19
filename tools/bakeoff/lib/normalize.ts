// Text normalisation applied to both the reference and every vendor
// transcript before scoring. The same rules run on both sides, so a rule only
// has to make equivalent spellings equal ("O(n²)" = "big O of n squared",
// "10^5" = "ten to the power five", "useEffect" vs "use effect" is handled by
// the term matcher, not here).

import { transliterate } from '../../../lib/voice/translit';

const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'hmm', 'hm', 'er', 'erm', 'ah', 'mm']);

const UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
const SCALES: Record<string, number> = {
  thousand: 1_000,
  lakh: 100_000,
  lakhs: 100_000,
  million: 1_000_000,
  crore: 10_000_000,
  crores: 10_000_000,
};

const SUPERSCRIPTS: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
};

/** Character-level clean-up; returns lower-case words separated by spaces. */
function cleanChars(input: string): string {
  // Superscripts first: NFKC would turn "n²" into "n2".
  let s = input.replace(
    /[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,
    (m) => ' ^' + [...m].map((c) => SUPERSCRIPTS[c]).join('') + ' ',
  );
  s = transliterate(s.normalize('NFKC'));
  s = s.toLowerCase();
  s = s.replace(/[’‘`]/g, "'");
  s = s.replace(/c\+\+/g, ' c plus plus ');
  s = s.replace(/c#/g, ' c sharp ');
  s = s.replace(/\+/g, ' plus ');
  s = s.replace(/#/g, ' sharp ');
  s = s.replace(/\^|\*\*/g, ' pow ');
  s = s.replace(/%/g, ' percent ');
  s = s.replace(/&/g, ' and ');
  s = s.replace(/'s\b/g, '');
  s = s.replace(/'/g, '');
  s = s.replace(/(\d),(?=\d{2,3}\b)/g, '$1'); // 1,000 / 1,00,000 → digits
  s = s.replace(/(\d)\.(\d)/g, '$1 point $2');
  // "300ms" → "300 ms", "p99" → "p 99", "3NF" → "3 nf" (the term matcher re-joins them).
  s = s.replace(/(\d)([a-z])/g, '$1 $2');
  s = s.replace(/([a-z])(\d)/g, '$1 $2');
  s = s.replace(/[^a-z0-9]+/g, ' ');
  return s.trim();
}

/** Turns runs of English number words (and digits followed by scale words) into digits. */
function numberWordsToDigits(tokens: string[]): string[] {
  const out: string[] = [];
  let total = 0;
  let current = 0;
  let active = false;
  let lastKind: 'unit' | 'teen' | 'tens' | 'hundred' | 'scale' | null = null;

  const flush = () => {
    if (active) out.push(String(total + current));
    total = 0;
    current = 0;
    active = false;
    lastKind = null;
  };

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const isDigits = /^\d+$/.test(t);
    if (t in UNITS || isDigits) {
      const v = isDigits ? Number(t) : UNITS[t];
      const kind = v < 10 && !isDigits ? 'unit' : 'teen';
      // A digit token only joins a following scale word ("10 lakh"), never other words.
      if (isDigits) {
        flush();
        const next = tokens[i + 1];
        if (next && next in SCALES) {
          current = v;
          active = true;
          lastKind = 'teen';
          continue;
        }
        out.push(t);
        continue;
      }
      if (active && (lastKind === 'unit' || lastKind === 'teen')) flush(); // "nine eight" = 9 8
      if (active && lastKind === 'tens' && kind === 'teen') flush(); // "twenty twelve"
      current += v;
      active = true;
      lastKind = kind;
      continue;
    }
    if (t in TENS) {
      if (active && lastKind !== 'hundred' && lastKind !== 'scale') flush();
      current += TENS[t];
      active = true;
      lastKind = 'tens';
      continue;
    }
    if (t === 'hundred' && active && lastKind !== 'hundred') {
      current = (current || 1) * 100;
      lastKind = 'hundred';
      continue;
    }
    if (t in SCALES && active) {
      total += (current || 1) * SCALES[t];
      current = 0;
      lastKind = 'scale';
      continue;
    }
    if (
      t === 'and' &&
      active &&
      lastKind === 'hundred' &&
      tokens[i + 1] &&
      (tokens[i + 1] in UNITS || tokens[i + 1] in TENS)
    ) {
      continue; // "three hundred and five"
    }
    flush();
    out.push(t);
  }
  flush();
  return out;
}

const COMPLEXITY_VARS = new Set(['n', 'm', 'k', 'v', 'e', 'h', 'w', 'l']);

/** Spoken maths and complexity phrases → one canonical form. */
function canonicalMath(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next = tokens[i + 1];
    const prev = out[out.length - 1];
    // "big o of" / "big o" / "o of" → "o"
    if (t === 'big' && next === 'o') {
      out.push('o');
      i += tokens[i + 2] === 'of' ? 2 : 1;
      continue;
    }
    if (t === 'o' && next === 'of') {
      out.push('o');
      i += 1;
      continue;
    }
    // "to the power of" / "raised to the power" / "power of" → "pow"
    if (t === 'to' && next === 'the' && tokens[i + 2] === 'power') {
      i += 2;
      out.push('pow');
      if (tokens[i + 1] === 'of') i++;
      continue;
    }
    if (t === 'raised' && next === 'to') {
      i += 1;
      if (tokens[i + 1] === 'the' && tokens[i + 2] === 'power') i += 2;
      if (tokens[i + 1] === 'of') i++;
      out.push('pow');
      continue;
    }
    if (t === 'power' || t === 'pow') {
      out.push('pow');
      if (next === 'of') i++;
      continue;
    }
    // "n squared" / "n square" / "2 cube" → "n pow 2"
    const afterOperand = prev !== undefined && (/^\d+$/.test(prev) || COMPLEXITY_VARS.has(prev));
    if ((t === 'squared' || (t === 'square' && afterOperand && next !== 'root')) && afterOperand) {
      out.push('pow', '2');
      continue;
    }
    if ((t === 'cubed' || t === 'cube') && afterOperand) {
      out.push('pow', '3');
      continue;
    }
    if (t === 'nlogn') {
      out.push('n', 'log', 'n');
      continue;
    }
    if (t === 'logn') {
      out.push('log', 'n');
      continue;
    }
    out.push(t);
  }
  return out;
}

/** British → American spelling, applied to both sides ("normalisation" = "normalization"). */
function spelling(token: string): string {
  return token
    .replace(/isation(s?)$/, 'ization$1')
    .replace(/ising$/, 'izing')
    .replace(/ised$/, 'ized')
    .replace(/ise(s?)$/, 'ize$1');
}

/** Normalised word tokens, ready for WER. */
export function normalizeTokens(text: string): string[] {
  const cleaned = cleanChars(text);
  if (!cleaned) return [];
  const words = cleaned.split(' ').filter((w) => !FILLERS.has(w));
  return canonicalMath(numberWordsToDigits(words)).map(spelling);
}

export function normalizeText(text: string): string {
  return normalizeTokens(text).join(' ');
}

/**
 * Loose key for comparing romanised Hindi spelt different ways
 * ("pehle" / "pahle" / "पहले", "hai" / "है", "kyun" / "kyon"): consonant
 * skeleton without vowels, "h", "y" or doubled letters. Used for the Hinglish
 * WER only, where spelling is not the thing being tested.
 */
export function looseKey(token: string): string {
  if (/^\d+$/.test(token)) return token;
  const s = token
    .replace(/ph/g, 'f')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/c/g, 'k')
    .replace(/[aeiouyh]/g, '')
    .replace(/(.)\1+/g, '$1');
  return s || '~';
}
