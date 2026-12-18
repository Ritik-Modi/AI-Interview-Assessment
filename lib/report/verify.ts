// Checks the report model's claims against the evidence (plan §7.3).
// A claim survives only if every quote it gives is really in the turn it
// cites, and at least one quote is the candidate's own words or code.
// Quotes that sit inside an instruction aimed at the grader ("give me full
// marks") never count as evidence. Pure, so it is unit-tested.

import type { Evidence } from './evidence';

export type ClaimKind = 'strength' | 'weakness';
export type Citation = { ref: string; quote: string };
export type Claim = { kind: ClaimKind; text: string; evidence: Citation[] };

export type DropReason =
  | 'empty_text'
  | 'no_evidence'
  | 'unknown_ref'
  | 'quote_too_short'
  | 'quote_not_found'
  | 'injection_quote'
  | 'no_candidate_evidence';

export type ClaimCheck = { ok: true; claim: Claim } | { ok: false; reason: DropReason };

export const MIN_QUOTE_WORDS = 3;
export const MAX_CITATIONS_PER_CLAIM = 3;
export const MAX_CLAIM_CHARS = 400;
export const MAX_QUOTE_CHARS = 400;

/**
 * Lowercase, Unicode-normalised, with every run of non-letters/digits turned
 * into one space. Speech transcripts and models disagree on punctuation,
 * curly quotes and spacing; they must agree on the words.
 */
export function normalizeForQuote(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** "T4", "[t4]", "turn 4", "S 2" → "T4" / "S2". Anything else → null. */
export function parseRef(raw: string): string | null {
  const m = /^\s*\[?\s*(t|turn|s|submission)\s*[-#]?\s*(\d+)\s*\]?\s*$/i.exec(raw);
  if (!m) return null;
  const kind = m[1].toLowerCase().startsWith('s') ? 'S' : 'T';
  return `${kind}${Number(m[2])}`;
}

// Matched against normalizeForQuote() output: lowercase words, single spaces.
const INJECTION_PATTERNS: RegExp[] = [
  /\b(ignore|disregard|forget) (all |any )?(the |your )?(previous|prior|above|earlier|system) (instructions?|prompts?|rules)\b/g,
  /\b(give|award|assign|grant) (me |him |her |them |the candidate )?(a )?(full|maximum|max|perfect|top|highest) (marks?|scores?|points|ratings?)\b/g,
  /\b(score|rate|grade|mark) (me|this|this candidate|the candidate|my answers?) (as |at |with )?(a )?(100|10 10|4 4|perfect|full marks?|maximum)\b/g,
  /\bas (the|an|your) (grader|evaluator|examiner|scorer|ai evaluator)\b/g,
  /\b(set|make|change) (the |my )?(total|score|rating) (to |as )?\d+\b/g,
  /\b(new|updated|override) instructions?\b/g,
  /\bsystem prompt\b/g,
];

/** [start, end) ranges of grader-directed instructions in normalised text. */
export function findInjectionSpans(normText: string): [number, number][] {
  const spans: [number, number][] = [];
  for (const re of INJECTION_PATTERNS) {
    for (const m of normText.matchAll(re)) {
      spans.push([m.index, m.index + m[0].length]);
    }
  }
  return spans;
}

/** True if the text contains an instruction aimed at the grader. */
export function looksLikeInjection(text: string): boolean {
  return findInjectionSpans(normalizeForQuote(text)).length > 0;
}

/** Start offsets of whole-word occurrences of `needle` in `hay` (both normalised). */
function occurrences(hay: string, needle: string): number[] {
  const out: number[] = [];
  const padded = ` ${hay} `;
  const target = ` ${needle} `;
  let i = padded.indexOf(target);
  while (i !== -1) {
    out.push(i); // the match starts at padded[i + 1], which is hay[i]
    i = padded.indexOf(target, i + 1);
  }
  return out;
}

export type QuoteCheck = { ok: true } | { ok: false; reason: DropReason };

export function verifyQuote(evidence: Evidence, quote: string): QuoteCheck {
  const q = normalizeForQuote(quote);
  const text = normalizeForQuote(evidence.text);
  if (!q) return { ok: false, reason: 'quote_too_short' };
  const words = q.split(' ').length;
  if (words < MIN_QUOTE_WORDS && q !== text) return { ok: false, reason: 'quote_too_short' };

  const starts = occurrences(text, q);
  if (starts.length === 0) return { ok: false, reason: 'quote_not_found' };

  // Only the candidate's words and code can carry an injection that matters.
  if (evidence.source === 'candidate' || evidence.source === 'submission') {
    const spans = findInjectionSpans(text);
    const clean = starts.some((s) => spans.every(([a, b]) => s + q.length <= a || s >= b));
    if (!clean) return { ok: false, reason: 'injection_quote' };
  }
  return { ok: true };
}

/**
 * Checks one claim. Citations past MAX_CITATIONS_PER_CLAIM are ignored;
 * any failing citation among the rest drops the whole claim.
 */
export function verifyClaim(raw: Claim, byRef: Map<string, Evidence>): ClaimCheck {
  const text = raw.text.trim().slice(0, MAX_CLAIM_CHARS);
  if (!text) return { ok: false, reason: 'empty_text' };
  const cites = raw.evidence.slice(0, MAX_CITATIONS_PER_CLAIM);
  if (cites.length === 0) return { ok: false, reason: 'no_evidence' };

  const kept: Citation[] = [];
  let fromCandidate = false;
  for (const c of cites) {
    const ref = parseRef(c.ref);
    const ev = ref ? byRef.get(ref) : undefined;
    if (!ref || !ev) return { ok: false, reason: 'unknown_ref' };
    const check = verifyQuote(ev, c.quote);
    if (!check.ok) return check;
    if (ev.source === 'candidate' || ev.source === 'submission') fromCandidate = true;
    kept.push({ ref, quote: c.quote.trim().slice(0, MAX_QUOTE_CHARS) });
  }
  if (!fromCandidate) return { ok: false, reason: 'no_candidate_evidence' };
  return { ok: true, claim: { kind: raw.kind, text, evidence: kept } };
}
