// =====================================================================
// problem.ts — Unified problem types used across all data banks
// (Codeforces, LeetCode, GitHub datasets).
//
// The `problems` table itself is defined in lib/db/schema/problems.ts.
// This file holds the app-layer shapes the /api/problems/* routes return.
// =====================================================================

/** Difficulty levels matching the `problem_difficulty` enum in Postgres. */
export type ProblemDifficulty = 'easy' | 'medium' | 'hard';

/** Sources we pull problems from. */
export type ProblemSource = 'codeforces' | 'leetcode' | 'github' | 'custom';

/**
 * Normalized problem shape that all data banks map into.
 * This is the shape returned by the /api/problems/* routes.
 */
export interface CodingProblem {
  id: string;
  source: ProblemSource;
  title: string;
  difficulty: ProblemDifficulty;
  tags: string[];
  description: string;
  url: string;
  examples?: { input: string; output: string }[];
  /** Mapped from CF `rating` or LC difficulty — kept for filtering. */
  rating?: number;
}

// ─── Codeforces-specific raw types ──────────────────────────────────────

/** Raw problem object from the Codeforces API response. */
export interface CFProblem {
  contestId: number;
  index: string; // e.g. "A", "B", "C"
  name: string;
  type: string; // "PROGRAMMING" | "QUESTION"
  rating?: number; // undefined for unrated problems
  tags: string[];
}

/** Raw problem statistics from the Codeforces API response. */
export interface CFProblemStatistics {
  contestId: number;
  index: string;
  solvedCount: number;
}

/** Full response shape from `problemset.problems`. */
export interface CFApiResponse {
  status: 'OK' | 'FAILED';
  comment?: string;
  result: {
    problems: CFProblem[];
    problemStatistics: CFProblemStatistics[];
  };
}
