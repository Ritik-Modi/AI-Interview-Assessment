// =====================================================================
// seed-codeforces.ts — One-time seed script for Codeforces problems.
//
// Pulls all problems from the CF API, maps ratings to difficulty levels,
// and inserts them into the Supabase `problems` table.
//
// Run with:  npx tsx scripts/seed-codeforces.ts
// (requires .env.local to be loaded — dotenv is handled below)
// =====================================================================

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

// ─── Environment ─────────────────────────────────────────────────────────

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// ─── Types (inlined to avoid server-only import) ─────────────────────────

type ProblemDifficulty = 'easy' | 'medium' | 'hard';

interface CFProblem {
  contestId: number;
  index: string;
  name: string;
  type: string;
  rating?: number;
  tags: string[];
}

interface CFApiResponse {
  status: 'OK' | 'FAILED';
  comment?: string;
  result: {
    problems: CFProblem[];
    problemStatistics: { contestId: number; index: string; solvedCount: number }[];
  };
}

// ─── Helpers ─────────────────────────────────────────────────────────────

function ratingToDifficulty(rating: number | undefined): ProblemDifficulty {
  if (!rating || rating <= 1200) return 'easy';
  if (rating <= 1800) return 'medium';
  return 'hard';
}

// ─── Main ────────────────────────────────────────────────────────────────

async function main() {
  console.log('🔄 Fetching problems from Codeforces API...');

  const res = await fetch('https://codeforces.com/api/problemset.problems');
  if (!res.ok) {
    throw new Error(`CF API returned ${res.status}: ${res.statusText}`);
  }

  const data: CFApiResponse = await res.json();
  if (data.status !== 'OK') {
    throw new Error(`CF API returned FAILED: ${data.comment}`);
  }

  const cfProblems = data.result.problems;
  console.log(`✅ Fetched ${cfProblems.length} problems from Codeforces`);

  // Filter to only rated problems (unrated have no difficulty signal)
  const ratedProblems = cfProblems.filter((p) => p.rating !== undefined);
  console.log(`📊 ${ratedProblems.length} have ratings (skipping ${cfProblems.length - ratedProblems.length} unrated)`);

  // Map to DB insert shape
  const rows = ratedProblems.map((p) => ({
    title: p.name,
    description: `Solve "${p.name}" — a ${p.tags.join(', ')} problem from Codeforces.`,
    difficulty: ratingToDifficulty(p.rating),
    tags: p.tags,
    roles: ['swe', 'backend', 'frontend'],
    test_cases: [] as unknown[],
    source: 'codeforces',
  }));

  // Clear existing CF problems
  console.log('🗑️  Clearing existing Codeforces problems from DB...');
  const { error: deleteError } = await supabase
    .from('problems')
    .delete()
    .eq('source', 'codeforces');

  if (deleteError) {
    throw new Error(`Failed to clear old problems: ${deleteError.message}`);
  }

  // Insert in batches of 500
  const BATCH_SIZE = 500;
  let inserted = 0;

  console.log(`📤 Inserting ${rows.length} problems in batches of ${BATCH_SIZE}...`);

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    const { error } = await supabase.from('problems').insert(batch);

    if (error) {
      console.error(`  ⚠️  Batch ${Math.floor(i / BATCH_SIZE) + 1} failed:`, error.message);
      continue;
    }

    inserted += batch.length;
    const progress = Math.round((inserted / rows.length) * 100);
    console.log(`  ✓ Batch ${Math.floor(i / BATCH_SIZE) + 1} — ${inserted}/${rows.length} (${progress}%)`);
  }

  console.log(`\n🎉 Done! Inserted ${inserted} Codeforces problems into the database.`);
  console.log(`   • Easy:   ${rows.filter((r) => r.difficulty === 'easy').length}`);
  console.log(`   • Medium: ${rows.filter((r) => r.difficulty === 'medium').length}`);
  console.log(`   • Hard:   ${rows.filter((r) => r.difficulty === 'hard').length}`);
}

main().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
