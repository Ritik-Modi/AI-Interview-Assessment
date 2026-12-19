// Rough Devanagari → Latin transliteration, so a Hindi word that one vendor
// writes as "है" and another as "hai" can be compared. It is not a standard
// scheme (ITRANS/IAST); it only needs to land both spellings on the same loose
// key (see looseKey in tools/bakeoff/lib/normalize.ts). The voice worker also
// uses it to turn Hindi fillers from STT into Latin script (fillers.ts).

const VOWELS: Record<string, string> = {
  अ: 'a',
  आ: 'aa',
  इ: 'i',
  ई: 'ii',
  उ: 'u',
  ऊ: 'uu',
  ऋ: 'ri',
  ए: 'e',
  ऐ: 'ai',
  ओ: 'o',
  औ: 'au',
  ऑ: 'o',
  ऍ: 'e',
};

const MATRAS: Record<string, string> = {
  'ा': 'aa',
  'ि': 'i',
  'ी': 'ii',
  'ु': 'u',
  'ू': 'uu',
  'ृ': 'ri',
  'े': 'e',
  'ै': 'ai',
  'ो': 'o',
  'ौ': 'au',
  'ॉ': 'o',
  'ॅ': 'e',
};

const CONSONANTS: Record<string, string> = {
  क: 'k',
  ख: 'kh',
  ग: 'g',
  घ: 'gh',
  ङ: 'n',
  च: 'ch',
  छ: 'chh',
  ज: 'j',
  झ: 'jh',
  ञ: 'n',
  ट: 't',
  ठ: 'th',
  ड: 'd',
  ढ: 'dh',
  ण: 'n',
  त: 't',
  थ: 'th',
  द: 'd',
  ध: 'dh',
  न: 'n',
  प: 'p',
  फ: 'ph',
  ब: 'b',
  भ: 'bh',
  म: 'm',
  य: 'y',
  र: 'r',
  ल: 'l',
  व: 'v',
  श: 'sh',
  ष: 'sh',
  स: 's',
  ह: 'h',
  ळ: 'l',
};

// Consonant + nukta (written as one code point or as consonant + U+093C).
const NUKTA_FORMS: Record<string, string> = {
  क: 'q',
  ख: 'kh',
  ग: 'g',
  ज: 'z',
  ड: 'r',
  ढ: 'rh',
  फ: 'f',
  य: 'y',
};
const PRECOMPOSED_NUKTA: Record<string, string> = {
  क़: 'q',
  ख़: 'kh',
  ग़: 'g',
  ज़: 'z',
  ड़: 'r',
  ढ़: 'rh',
  फ़: 'f',
  य़: 'y',
};

const VIRAMA = '्';
const NUKTA = '़';
const DIGITS = '०१२३४५६७८९';

export function hasDevanagari(s: string): boolean {
  return /[\u0900-\u097F]/.test(s);
}

/** Transliterates Devanagari runs; other characters pass through unchanged. */
export function transliterate(input: string): string {
  if (!hasDevanagari(input)) return input;
  // Split precomposed nukta letters into base + nukta so one path handles both.
  const s = input.normalize('NFD');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const digit = DIGITS.indexOf(ch);
    if (digit >= 0) {
      out += String(digit);
      continue;
    }
    if (ch in VOWELS) {
      out += VOWELS[ch];
      continue;
    }
    if (ch in CONSONANTS || ch in PRECOMPOSED_NUKTA) {
      let base = PRECOMPOSED_NUKTA[ch] ?? CONSONANTS[ch];
      let j = i + 1;
      if (s[j] === NUKTA) {
        base = NUKTA_FORMS[ch] ?? base;
        j++;
      }
      const next = s[j];
      if (next === VIRAMA) {
        out += base;
        i = j;
      } else if (next !== undefined && next in MATRAS) {
        out += base + MATRAS[next];
        i = j;
      } else {
        // Inherent vowel, dropped at the end of a word (schwa deletion).
        const endOfWord = next === undefined || !/[\u0900-\u097F]/.test(next);
        out += endOfWord && i > 0 && /[\u0900-\u097F]/.test(s[i - 1] ?? '') ? base : base + 'a';
        i = j - 1;
      }
      continue;
    }
    if (ch === 'ं' || ch === 'ँ') {
      out += 'n';
      continue;
    }
    if (ch === 'ः') {
      out += 'h';
      continue;
    }
    if (ch === '।' || ch === '॥') {
      out += '.';
      continue;
    }
    if (ch === NUKTA || ch === VIRAMA) continue;
    out += ch;
  }
  return out;
}
