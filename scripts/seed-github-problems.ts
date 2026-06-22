// =====================================================================
// seed-github-problems.ts — Seed script for GitHub problem datasets.
//
// Downloads (or reads from local data/ folder) the two repos:
//   1. donnemartin/interactive-coding-challenges
//   2. MaximAbramchuck/awesome-interview-questions
//
// Runs the parsers, then upserts into the Supabase `problems` table.
//
// Run with:  npx tsx scripts/seed-github-problems.ts
// =====================================================================

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import {
  parseInteractiveCodingChallenges,
  parseAwesomeInterviewQuestions,
  type ParsedProblem,
} from './parse-github-problems';

// ─── Environment ─────────────────────────────────────────────────────────

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// ─── Config ──────────────────────────────────────────────────────────────

const DATA_DIR = path.resolve(__dirname, '..', 'data');

const REPOS = [
  {
    name: 'interactive-coding-challenges',
    url: 'https://github.com/donnemartin/interactive-coding-challenges.git',
    localDir: path.join(DATA_DIR, 'interactive-coding-challenges'),
  },
  {
    name: 'awesome-interview-questions',
    url: 'https://github.com/MaximAbramchuck/awesome-interview-questions.git',
    localDir: path.join(DATA_DIR, 'awesome-interview-questions'),
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────

function ensureRepo(repo: { name: string; url: string; localDir: string }) {
  if (fs.existsSync(repo.localDir)) {
    console.log(`  ${repo.name}: already cloned at ${repo.localDir}`);
    return;
  }

  console.log(`  ${repo.name}: cloning from ${repo.url}...`);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  execSync(`git clone --depth 1 ${repo.url} "${repo.localDir}"`, {
    stdio: 'inherit',
  });
  console.log(`  ${repo.name}: clone complete`);
}

// ─── Main ────────────────────────────────────────────────────────────────

async function main() {
  // Step 1: Ensure repos are downloaded
  console.log('Downloading GitHub datasets...');
  for (const repo of REPOS) {
    ensureRepo(repo);
  }

  // Step 2: Parse problems
  console.log('\nParsing interactive-coding-challenges...');
  const iccProblems = parseInteractiveCodingChallenges(REPOS[0].localDir);
  console.log(`  Found ${iccProblems.length} coding problems`);

  console.log('\nParsing awesome-interview-questions...');
  const aiqProblems = parseAwesomeInterviewQuestions(REPOS[1].localDir);
  console.log(`  Found ${aiqProblems.length} interview Q&A entries`);

  const allProblems: ParsedProblem[] = [...iccProblems, ...aiqProblems];
  console.log(`\nTotal parsed: ${allProblems.length} problems`);

  if (allProblems.length === 0) {
    console.log('No problems to insert. Exiting.');
    return;
  }

  // Step 3: Clear existing GitHub problems
  console.log('\nClearing existing GitHub problems from DB...');
  const { error: deleteError } = await supabase
    .from('problems')
    .delete()
    .eq('source', 'github');

  if (deleteError) {
    throw new Error(`Failed to clear old problems: ${deleteError.message}`);
  }

  // Step 4: Insert in batches
  const rows = allProblems.map((p) => ({
    title: p.title,
    description: p.description,
    difficulty: p.difficulty,
    tags: p.tags,
    roles: p.roles,
    test_cases: p.test_cases,
    source: 'github',
    solution_code: p.solution_code || null,
    language: p.language || null,
  }));

  const BATCH_SIZE = 500;
  let inserted = 0;

  console.log(`Inserting ${rows.length} problems in batches of ${BATCH_SIZE}...`);

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    const { error } = await supabase.from('problems').insert(batch);

    if (error) {
      console.error(`  Batch ${Math.floor(i / BATCH_SIZE) + 1} failed:`, error.message);
      continue;
    }

    inserted += batch.length;
    const progress = Math.round((inserted / rows.length) * 100);
    console.log(`  Batch ${Math.floor(i / BATCH_SIZE) + 1} — ${inserted}/${rows.length} (${progress}%)`);
  }

  console.log(`\nDone! Inserted ${inserted} GitHub problems into the database.`);

  const easy = rows.filter((r) => r.difficulty === 'easy').length;
  const medium = rows.filter((r) => r.difficulty === 'medium').length;
  const hard = rows.filter((r) => r.difficulty === 'hard').length;
  console.log(`  Easy:   ${easy}`);
  console.log(`  Medium: ${medium}`);
  console.log(`  Hard:   ${hard}`);
  console.log(`  Coding challenges (ICC): ${iccProblems.length}`);
  console.log(`  Interview Q&A (AIQ):     ${aiqProblems.length}`);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
