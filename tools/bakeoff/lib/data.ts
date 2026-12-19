// Where the bake-off keeps its files, and helpers to read them. Everything
// lives under tools/bakeoff/data/ (git-ignored: it holds people's voices).

import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';
import { PROMPTS, type Prompt } from '../prompts';
import { normalizeTokens } from './normalize';
import { containsTerm, parseTerms, type Term } from './score';

export const ROOT = path.resolve(__dirname, '..');
export const DATA = process.env.BAKEOFF_DATA ? path.resolve(process.env.BAKEOFF_DATA) : path.join(ROOT, 'data');
export const RECORDINGS = path.join(DATA, 'recordings');
export const RESULTS = path.join(DATA, 'results');
export const TERMS_FILE = path.resolve(ROOT, '../../evals/tech-terms.txt');

/** Loads vendor keys from .env.local without overriding the shell. */
export function loadEnv(): void {
  const file = path.resolve(ROOT, '../../.env.local');
  if (!fs.existsSync(file)) return;
  const parsed = parse(fs.readFileSync(file));
  for (const [k, v] of Object.entries(parsed)) {
    if (process.env[k] === undefined && /^(SARVAM|DEEPGRAM|ELEVENLABS|BAKEOFF)_/.test(k)) process.env[k] = v;
  }
}

let termsCache: Term[] | null = null;
export function loadTerms(): Term[] {
  termsCache ??= parseTerms(fs.readFileSync(TERMS_FILE, 'utf8'));
  return termsCache;
}

export const MAX_KEYTERMS = 50; // Sarvam's limit; the same list goes to every vendor.

/**
 * Keyterms for a prompt ("+kt" runs): terms an interviewer would know to
 * expect for this question (read prompts: the ones in the text), then the
 * rest of the prompt's topic, capped at 50. Free prompts get the topic list only.
 */
export function keytermsFor(prompt: Prompt): string[] {
  const terms = loadTerms();
  const out: string[] = [];
  if (prompt.kind !== 'free') {
    const tokens = normalizeTokens(prompt.text);
    for (const t of terms) if (containsTerm(tokens, t)) out.push(t.spellings[0]);
  }
  for (const t of terms) {
    if (out.length >= MAX_KEYTERMS) break;
    if (t.topic === prompt.topic && !out.includes(t.spellings[0])) out.push(t.spellings[0]);
  }
  return out.slice(0, MAX_KEYTERMS);
}

export type Device = 'laptop' | 'phone';

export interface SessionMeta {
  sessionId: string;
  speaker: string;
  device: Device;
  region: string;
  firstLanguage: string;
  environment: string;
  micLabel?: string;
  consentAt: string;
  createdAt: string;
}

export interface Recording {
  sessionId: string;
  prompt: Prompt;
  wavPath: string;
  /** Reference transcript: the prompt text for read prompts, the typed reference for free ones. */
  reference: string | null;
  session: SessionMeta;
}

export const SESSION_ID = /^S\d{2,3}-(laptop|phone)$/;

export function readSession(sessionId: string): SessionMeta | null {
  const file = path.join(RECORDINGS, sessionId, 'session.json');
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as SessionMeta;
}

export function referencePath(sessionId: string, promptId: string): string {
  return path.join(RECORDINGS, sessionId, `${promptId}.ref.txt`);
}

export function listRecordings(): Recording[] {
  if (!fs.existsSync(RECORDINGS)) return [];
  const out: Recording[] = [];
  for (const sessionId of fs.readdirSync(RECORDINGS).sort()) {
    if (!SESSION_ID.test(sessionId)) continue;
    const session = readSession(sessionId);
    if (!session) continue;
    for (const prompt of PROMPTS) {
      const wavPath = path.join(RECORDINGS, sessionId, `${prompt.id}.wav`);
      if (!fs.existsSync(wavPath)) continue;
      const refFile = referencePath(sessionId, prompt.id);
      const typed = fs.existsSync(refFile) ? fs.readFileSync(refFile, 'utf8').trim() : '';
      // A typed reference also overrides a read prompt (the speaker misread it).
      const reference = typed || (prompt.kind === 'free' ? null : prompt.text);
      out.push({ sessionId, prompt, wavPath, reference, session });
    }
  }
  return out;
}

export function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

export function readJson<T>(file: string): T | null {
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as T) : null;
}

/** Parses "--name value" and "--flag" arguments. */
export function args(argv = process.argv.slice(2)): Map<string, string> {
  const m = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      m.set(a.slice(2), next);
      i++;
    } else {
      m.set(a.slice(2), 'true');
    }
  }
  return m;
}

/** Runs `fn` over items with at most `limit` in flight. */
export async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}
