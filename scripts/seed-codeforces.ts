// =====================================================================
// seed-codeforces.ts — One-time seed script for Codeforces problems.
//
// Pulls all problems from the CF API, maps ratings to difficulty levels,
// and replaces the Codeforces rows in the `problems` table. Metadata and
// links only, never statements (plan §7.5).
//
// Run with:  pnpm exec tsx scripts/seed-codeforces.ts  (reads DATABASE_URL)
// =====================================================================

import type { NewProblem } from '../lib/db/schema';
import {
  describeDatabase,
  openScriptDb,
  replaceProblemsForSource,
  requireDatabaseUrl,
} from './lib/db';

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
  console.log(
    `📊 ${ratedProblems.length} have ratings (skipping ${cfProblems.length - ratedProblems.length} unrated)`,
  );

  // Map to DB insert shape
  const rows: NewProblem[] = ratedProblems.map((p) => ({
    title: p.name,
    description: `Solve "${p.name}" — a ${p.tags.join(', ')} problem from Codeforces.`,
    difficulty: ratingToDifficulty(p.rating),
    tags: p.tags,
    roles: ['swe', 'backend', 'frontend'],
    test_cases: [],
    source: 'codeforces',
    source_id: `${p.contestId}/${p.index}`,
    source_url: `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`,
  }));

  const url = requireDatabaseUrl();
  const { db, client } = openScriptDb(url);
  let inserted: number;
  try {
    console.log(`📤 Replacing Codeforces problems in ${describeDatabase(url)}...`);
    inserted = await replaceProblemsForSource(db, 'codeforces', rows);
  } finally {
    await client.end({ timeout: 5 });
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
