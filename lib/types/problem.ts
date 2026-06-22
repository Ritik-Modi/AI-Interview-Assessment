// =====================================================================
// problem.ts — Unified problem types used across all data banks
// (Codeforces, LeetCode, GitHub datasets).
//
// The DB schema (supabase/schema.sql) already defines a `problems` table
// with these fields. This file provides the app-layer TypeScript shapes
// for fetching, normalising, and inserting problems.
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

/**
 * Shape for inserting a problem into the Supabase `problems` table.
 * Maps to the existing schema columns.
 */
export interface ProblemInsert {
  title: string;
  description: string;
  difficulty: ProblemDifficulty;
  tags: string[];
  roles?: string[];
  test_cases?: { input: string; expected_output: string }[];
  source: ProblemSource;
  /** External identifier: "{contestId}/{index}" for CF, titleSlug for LC. */
  external_id?: string;
  /** Direct link to the original problem. */
  url?: string;
  /** Reference solution code (GitHub dataset problems). */
  solution_code?: string;
  /** Primary language of the solution (e.g. "python", "javascript"). */
  language?: string;
}

// ─── Codeforces-specific raw types ──────────────────────────────────────

/** Raw problem object from the Codeforces API response. */
export interface CFProblem {
  contestId: number;
  index: string;        // e.g. "A", "B", "C"
  name: string;
  type: string;         // "PROGRAMMING" | "QUESTION"
  rating?: number;      // undefined for unrated problems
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
