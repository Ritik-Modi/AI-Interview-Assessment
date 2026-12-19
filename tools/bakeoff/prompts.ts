// The 20 prompts every speaker records. Read prompts are written the way
// they should be spoken ("big O of n log n", "ten to the power five"), so the
// prompt text is the reference transcript. Free prompts have no reference
// until someone types one on the /refs page.
//
// Interviews are English only (D9), but candidates still say "haan", "acha"
// and "matlab", so two read prompts carry those fillers.

export type PromptKind = 'read-en' | 'read-fillers' | 'free';

export interface Prompt {
  id: string;
  kind: PromptKind;
  /** Topic in evals/tech-terms.txt, used for the keyterm list. */
  topic: string;
  /** Read prompts: the exact words. Free prompts: the question to answer. */
  text: string;
  /** Free prompts only: a hint shown under the question. */
  hint?: string;
  /** Contains Hindi words, so WER uses the loose romanised key (vendors may write them in Devanagari). */
  hinglish: boolean;
  maxSec: number;
}

export const PROMPTS: Prompt[] = [
  { id: 'p01', kind: 'read-en', topic: 'dsa', hinglish: false, maxSec: 20,
    text: 'I would use a HashMap to store each element and its index, so every lookup is big O of one.' },
  { id: 'p02', kind: 'read-en', topic: 'dsa', hinglish: false, maxSec: 20,
    text: "Dijkstra's algorithm uses a min heap as the priority queue, and it runs in big O of E log V." },
  { id: 'p03', kind: 'read-en', topic: 'dsa', hinglish: false, maxSec: 20,
    text: "Kadane's algorithm finds the maximum subarray sum in a single pass, which is big O of n." },
  { id: 'p04', kind: 'read-en', topic: 'dsa', hinglish: false, maxSec: 20,
    text: 'With memoisation, the recursive Fibonacci solution drops from exponential time to big O of n.' },
  { id: 'p05', kind: 'read-en', topic: 'dsa', hinglish: false, maxSec: 20,
    text: 'The constraints say n can be up to ten to the power five, so a big O of n squared brute force will time out.' },
  { id: 'p06', kind: 'read-en', topic: 'dsa', hinglish: false, maxSec: 20,
    text: 'First I sort the array, then I move two pointers from both ends, so overall it is big O of n log n.' },
  { id: 'p07', kind: 'read-en', topic: 'frontend', hinglish: false, maxSec: 20,
    text: 'In React, useEffect runs after the render, and the dependency array decides when it runs again.' },
  { id: 'p08', kind: 'read-en', topic: 'frontend', hinglish: false, maxSec: 20,
    text: 'I moved the shared state into Redux Toolkit and used useMemo so the filtered list is not recomputed.' },
  { id: 'p09', kind: 'read-en', topic: 'backend', hinglish: false, maxSec: 20,
    text: 'The Spring Boot service checks the JWT in a middleware before the request reaches the controller.' },
  { id: 'p10', kind: 'read-en', topic: 'backend', hinglish: false, maxSec: 20,
    text: 'We cache the response in Redis for three hundred seconds and put Nginx in front as a reverse proxy.' },
  { id: 'p11', kind: 'read-en', topic: 'cs-core', hinglish: false, maxSec: 20,
    text: 'A mutex lets only one thread into the critical section, while a semaphore can allow up to five.' },
  { id: 'p12', kind: 'read-en', topic: 'cs-core', hinglish: false, maxSec: 20,
    text: 'The TCP handshake has three steps, SYN, SYN-ACK and ACK, and it finishes before any data is sent.' },
  { id: 'p13', kind: 'read-en', topic: 'cs-core', hinglish: false, maxSec: 20,
    text: 'The database keeps a B+ tree index, and normalisation up to third normal form removes duplicate data.' },
  { id: 'p14', kind: 'read-fillers', topic: 'dsa', hinglish: true, maxSec: 25,
    text: 'Haan, so basically my approach is, first I sort the array, then I do a binary search, so overall it is big O of n log n.' },
  { id: 'p15', kind: 'read-fillers', topic: 'dsa', hinglish: true, maxSec: 25,
    text: 'Acha, matlab you are asking about space? Okay, ek second. It is big O of n, because of the HashSet.' },
  { id: 'p16', kind: 'read-en', topic: 'cs-core', hinglish: false, maxSec: 20,
    text: 'A deadlock happens when each process waits for a resource the other one holds, so neither can move forward.' },
  { id: 'p17', kind: 'free', topic: 'backend', hinglish: false, maxSec: 45,
    text: 'Tell us about one project you built. What did it do, and what was the hardest part?',
    hint: 'Answer naturally in English, about 30 seconds, as you would in an interview.' },
  { id: 'p18', kind: 'free', topic: 'dsa', hinglish: false, maxSec: 45,
    text: 'How would you find the first non-repeating character in a string? What is the time complexity?',
    hint: 'Explain it as you would to an interviewer, about 30 seconds.' },
  { id: 'p19', kind: 'free', topic: 'cs-core', hinglish: false, maxSec: 45,
    text: 'Which subject did you enjoy most in college, and why?',
    hint: 'Answer in English, about 30 seconds. Do not worry about filler words.' },
  { id: 'p20', kind: 'free', topic: 'cs-core', hinglish: false, maxSec: 45,
    text: 'What happens when you type a URL into the browser and press Enter?',
    hint: 'Go as deep as you like, about 30 seconds.' },
];

export function promptById(id: string): Prompt | undefined {
  return PROMPTS.find((p) => p.id === id);
}
