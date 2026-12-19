import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { looseKey, normalizeText } from './normalize';
import { transliterate } from '../../../lib/voice/translit';
import {
  compact,
  containsTerm,
  errorsOf,
  numberAccuracy,
  parseTerms,
  percentile,
  termRecall,
  wer,
  werCounts,
} from './score';
import { normalizeTokens } from './normalize';
import { PROMPTS } from '../prompts';

const TERMS = parseTerms(
  fs.readFileSync(path.join(__dirname, '../../../evals/tech-terms.txt'), 'utf8'),
);

describe('normalizeText', () => {
  it.each([
    ['Big O of n log n', 'O(n log n)'],
    ['big O of n squared', 'O(n²)'],
    ['big O of n squared', 'O(n^2)'],
    ['O of n square', 'O(n^2)'],
    ['ten to the power five', '10^5'],
    ['ten to the power of five', '10⁵'],
    ['three hundred seconds', '300 seconds'],
    ['one lakh', '100000'],
    ['twenty five', '25'],
    ['normalisation', 'normalization'],
    ["Dijkstra's algorithm", 'Dijkstra algorithm'],
    ['B plus tree', 'B+ tree'],
    ['c plus plus', 'C++'],
    ['1,000 users', 'one thousand users'],
    ['big O of one', 'O(1)'],
  ])('%s = %s', (a, b) => {
    expect(normalizeText(a)).toBe(normalizeText(b));
  });

  it('keeps spoken digit strings apart', () => {
    expect(normalizeText('nine eight four')).toBe('9 8 4');
  });

  it('drops fillers and punctuation', () => {
    expect(normalizeText('Um, so... the HashMap, uh, works!')).toBe('so the hashmap works');
  });

  it('does not turn "four" into "for"', () => {
    expect(normalizeText('four')).toBe('4');
  });
});

describe('transliterate + looseKey', () => {
  it('maps common Hindi words to the same loose key as their romanised spelling', () => {
    const pairs: [string, string][] = [
      ['है', 'hai'],
      ['पहले', 'pehle'],
      ['करो', 'karo'],
      ['में', 'mein'],
      ['नहीं', 'nahi'],
      ['मेरा', 'mera'],
      ['फिर', 'phir'],
      ['दूसरे', 'dusre'],
      ['ज़्यादा', 'zyada'],
    ];
    for (const [dev, rom] of pairs) {
      expect([dev, looseKey(normalizeText(dev))]).toEqual([dev, looseKey(normalizeText(rom))]);
    }
  });

  it('passes Latin text through', () => {
    expect(transliterate('HashMap')).toBe('HashMap');
  });
});

describe('werCounts', () => {
  it('counts substitutions, deletions and insertions', () => {
    expect(werCounts(['a', 'b', 'c'], ['a', 'x', 'c', 'd'])).toEqual({
      substitutions: 1,
      deletions: 0,
      insertions: 1,
      refWords: 3,
    });
    expect(werCounts(['a', 'b'], [])).toEqual({
      substitutions: 0,
      deletions: 2,
      insertions: 0,
      refWords: 2,
    });
    expect(werCounts([], ['a'])).toEqual({
      substitutions: 0,
      deletions: 0,
      insertions: 1,
      refWords: 0,
    });
  });

  it('is zero for equivalent spellings', () => {
    expect(errorsOf(wer('it runs in big O of n log n', 'It runs in O(n log n).'))).toBe(0);
  });

  it('uses loose keys for Hinglish', () => {
    const ref = 'Mera approach ye hai ki pehle array ko sort karo';
    const hyp = 'मेरा approach यह है कि पहले array को sort करो';
    expect(errorsOf(wer(ref, hyp, true))).toBeLessThanOrEqual(1);
    expect(errorsOf(wer(ref, hyp, false))).toBeGreaterThanOrEqual(3);
  });
});

describe('tech terms', () => {
  it('loads about 300 unique terms', () => {
    expect(TERMS.length).toBeGreaterThanOrEqual(280);
    expect(TERMS.length).toBeLessThanOrEqual(340);
  });

  it('matches across spacing and case', () => {
    const useEffect = TERMS.find((t) => t.name === 'useEffect')!;
    expect(containsTerm(normalizeTokens('then use effect runs'), useEffect)).toBe(true);
    const bplus = TERMS.find((t) => t.name === 'B+ tree')!;
    expect(containsTerm(normalizeTokens('a B plus tree index'), bplus)).toBe(true);
    const hashMap = TERMS.find((t) => t.name === 'HashMap')!;
    expect(containsTerm(normalizeTokens('I would use a hash map'), hashMap)).toBe(true);
  });

  it('does not match inside a longer word', () => {
    const map = { name: 'map', topic: 'x', keys: [compact('map')], spellings: ['map'] };
    expect(containsTerm(normalizeTokens('a hashmap'), map)).toBe(false);
  });

  it('reports missed terms', () => {
    const r = termRecall(
      "Dijkstra's algorithm uses a min heap",
      'dikstra algorithm uses a min heap',
      TERMS,
    );
    expect(r.expected).toContain('Dijkstra');
    expect(r.missed).toContain('Dijkstra');
    expect(r.recalled).toContain('min heap');
  });

  it('finds at least two terms in every read prompt', () => {
    for (const p of PROMPTS.filter((q) => q.kind !== 'free')) {
      const found = termRecall(p.text, p.text, TERMS).expected;
      expect([p.id, found.length >= 2]).toEqual([p.id, true]);
    }
  });
});

describe('numberAccuracy', () => {
  it('matches complexity expressions whole', () => {
    expect(numberAccuracy('big O of n squared', 'O(n²)').missed).toEqual([]);
    expect(numberAccuracy('big O of n squared', 'O(n)').missed).toEqual(['o(n pow 2)']);
    expect(numberAccuracy('up to ten to the power five', 'up to 10^5').matched).toEqual(['10^5']);
    expect(numberAccuracy('up to ten to the power five', 'up to 10 power 5').matched).toEqual([
      '10^5',
    ]);
    expect(numberAccuracy('up to ten to the power five', 'up to 105').missed).toEqual(['10^5']);
  });

  it('counts plain numbers', () => {
    const r = numberAccuracy('for three hundred seconds, up to five', 'for 300 seconds up to 5');
    expect(r.expected).toEqual(['300', '5']);
    expect(r.missed).toEqual([]);
  });
});

describe('percentile', () => {
  it('interpolates', () => {
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(percentile([], 50)).toBeNull();
  });
});
