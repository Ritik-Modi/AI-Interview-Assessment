// =====================================================================
// codeforces.ts — Codeforces API client with rate limiting.
//
// The CF API is public (no auth), but rate-limited to 1 request / 2 sec.
// We enforce this with a simple last-request timestamp gate.
//
// Main export: fetchCodeforcesProblems() which returns normalised
// CodingProblem[] suitable for caching and serving to the frontend.
// =====================================================================

import 'server-only';
import type {
  CFApiResponse,
  CFProblem,
  CodingProblem,
  ProblemDifficulty,
} from '@/lib/types/problem';

const CF_API_BASE = 'https://codeforces.com/api';
const MIN_REQUEST_INTERVAL_MS = 2_100; // 2.1s to stay safely under the 2s limit

// ─── Rate limiter ────────────────────────────────────────────────────────
let lastRequestAt = 0;

async function rateLimitGate(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastRequestAt;
  if (elapsed < MIN_REQUEST_INTERVAL_MS) {
    await new Promise((resolve) =>
      setTimeout(resolve, MIN_REQUEST_INTERVAL_MS - elapsed),
    );
  }
  lastRequestAt = Date.now();
}

// ─── Rating → Difficulty mapping ─────────────────────────────────────────
export function ratingToDifficulty(rating: number | undefined): ProblemDifficulty {
  if (!rating || rating <= 1200) return 'easy';
  if (rating <= 1800) return 'medium';
  return 'hard';
}

// ─── Difficulty → Rating range (for filtering) ──────────────────────────
export function difficultyToRatingRange(difficulty: ProblemDifficulty): {
  min: number;
  max: number;
} {
  switch (difficulty) {
    case 'easy':
      return { min: 800, max: 1200 };
    case 'medium':
      return { min: 1300, max: 1800 };
    case 'hard':
      return { min: 1900, max: 3500 };
  }
}

// ─── Build problem URL ───────────────────────────────────────────────────
function problemUrl(contestId: number, index: string): string {
  return `https://codeforces.com/problemset/problem/${contestId}/${index}`;
}

// ─── Normalize a CF problem to our unified shape ─────────────────────────
function normalizeProblem(cfProblem: CFProblem): CodingProblem {
  return {
    id: `cf-${cfProblem.contestId}-${cfProblem.index}`,
    source: 'codeforces',
    title: cfProblem.name,
    difficulty: ratingToDifficulty(cfProblem.rating),
    tags: cfProblem.tags,
    description: '',
    url: problemUrl(cfProblem.contestId, cfProblem.index),
    rating: cfProblem.rating,
  };
}

// ─── Main fetch function ─────────────────────────────────────────────────

export interface FetchCFOptions {
  tags?: string[];
  minRating?: number;
  maxRating?: number;
  count?: number;
}

export async function fetchCodeforcesProblems(
  options: FetchCFOptions = {},
): Promise<CodingProblem[]> {
  const { tags, minRating, maxRating, count } = options;

  const url = new URL(`${CF_API_BASE}/problemset.problems`);
  if (tags && tags.length > 0) {
    url.searchParams.set('tags', tags.join(';'));
  }

  await rateLimitGate();

  const res = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
    next: { revalidate: 3600 },
  });

  if (!res.ok) {
    throw new Error(`Codeforces API error: ${res.status} ${res.statusText}`);
  }

  const data: CFApiResponse = await res.json();

  if (data.status !== 'OK') {
    throw new Error(`Codeforces API returned FAILED: ${data.comment ?? 'unknown error'}`);
  }

  let problems = data.result.problems;

  if (minRating !== undefined || maxRating !== undefined) {
    problems = problems.filter((p) => {
      if (!p.rating) return false;
      if (minRating !== undefined && p.rating < minRating) return false;
      if (maxRating !== undefined && p.rating > maxRating) return false;
      return true;
    });
  }

  let normalized = problems.map(normalizeProblem);

  if (count !== undefined && count > 0) {
    normalized = normalized.slice(0, count);
  }

  return normalized;
}

export async function fetchCFByDifficulty(
  difficulty: ProblemDifficulty,
  options: Omit<FetchCFOptions, 'minRating' | 'maxRating'> = {},
): Promise<CodingProblem[]> {
  const { min, max } = difficultyToRatingRange(difficulty);
  return fetchCodeforcesProblems({ ...options, minRating: min, maxRating: max });
}
