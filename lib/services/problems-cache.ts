// =====================================================================
// problems-cache.ts — Supabase cache layer for the problems table.
//
// Provides helpers to:
//   • Check if problems from a given source exist and are fresh
//   • Bulk-insert normalised problems into the DB
//   • Query cached problems with filters
//
// This avoids hitting upstream APIs (Codeforces, LeetCode) on every
// user request. The seed scripts populate the cache, and the API routes
// read from it with a freshness check.
// =====================================================================

import 'server-only';
import { supabaseAdmin } from '@/app/src/lib/supabase/admin';
import type { ProblemDifficulty, ProblemInsert, CodingProblem } from '@/lib/types/problem';

// ─── Types ───────────────────────────────────────────────────────────────

interface ProblemsQueryOptions {
  source?: string;
  difficulty?: ProblemDifficulty;
  tags?: string[];
  limit?: number;
  offset?: number;
}

interface ProblemsRow {
  id: string;
  title: string;
  description: string;
  difficulty: ProblemDifficulty;
  tags: string[];
  roles: string[];
  test_cases: { input: string; expected_output: string }[];
  source: string | null;
  created_at: string;
}

// ─── Cache freshness ─────────────────────────────────────────────────────

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Check whether we have fresh cached problems for a given source.
 * Returns true if the newest row for that source is less than 24h old.
 */
export async function isCacheFresh(source: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from('problems')
    .select('created_at')
    .eq('source', source)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return false;

  const age = Date.now() - new Date(data.created_at).getTime();
  return age < CACHE_TTL_MS;
}

/**
 * Get total count of cached problems for a source.
 */
export async function getCachedCount(source: string): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from('problems')
    .select('*', { count: 'exact', head: true })
    .eq('source', source);

  if (error) throw new Error(`getCachedCount failed: ${error.message}`);
  return count ?? 0;
}

// ─── Query ───────────────────────────────────────────────────────────────

/**
 * Query cached problems with optional filters.
 */
export async function getCachedProblems(
  options: ProblemsQueryOptions = {},
): Promise<CodingProblem[]> {
  const { source, difficulty, tags, limit = 20, offset = 0 } = options;

  let query = supabaseAdmin()
    .from('problems')
    .select('id, title, description, difficulty, tags, source, created_at');

  if (source) {
    query = query.eq('source', source);
  }
  if (difficulty) {
    query = query.eq('difficulty', difficulty);
  }
  if (tags && tags.length > 0) {
    // Use the overlap operator to match problems that have ANY of the requested tags
    query = query.overlaps('tags', tags);
  }

  query = query.order('created_at', { ascending: false }).range(offset, offset + limit - 1);

  const { data, error } = await query;

  if (error) throw new Error(`getCachedProblems failed: ${error.message}`);

  return (data as ProblemsRow[]).map((row) => ({
    id: row.id,
    source: (row.source ?? 'custom') as CodingProblem['source'],
    title: row.title,
    difficulty: row.difficulty,
    tags: row.tags,
    description: row.description,
    url: '',
  }));
}

// ─── Insert ──────────────────────────────────────────────────────────────

/**
 * Bulk-insert problems into the cache.
 * Inserts in batches of 500 to respect Supabase payload limits.
 */
export async function insertProblems(problems: ProblemInsert[]): Promise<number> {
  if (problems.length === 0) return 0;

  const BATCH_SIZE = 500;
  let inserted = 0;

  for (let i = 0; i < problems.length; i += BATCH_SIZE) {
    const batch = problems.slice(i, i + BATCH_SIZE).map((p) => ({
      title: p.title,
      description: p.description || '',
      difficulty: p.difficulty,
      tags: p.tags,
      roles: p.roles ?? [],
      test_cases: p.test_cases ?? [],
      source: p.source,
    }));

    const { data, error } = await supabaseAdmin()
      .from('problems')
      .insert(batch)
      .select('id');

    if (error) {
      console.error(`[problems-cache] Batch insert failed at offset ${i}:`, error.message);
      continue;
    }

    inserted += data?.length ?? batch.length;
  }

  return inserted;
}

/**
 * Delete all cached problems for a given source.
 * Used by the seed script before re-populating.
 */
export async function clearProblemsForSource(source: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from('problems')
    .delete()
    .eq('source', source);

  if (error) throw new Error(`clearProblemsForSource(${source}) failed: ${error.message}`);
}
