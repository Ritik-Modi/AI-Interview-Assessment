// =====================================================================
// seed-github-problems.ts — Seed script for GitHub problem datasets.
//
// Downloads (or reads from local data/ folder) the two repos:
//   1. donnemartin/interactive-coding-challenges
//   2. MaximAbramchuck/awesome-interview-questions
//
// Runs the parsers, then replaces the 'github' rows in `problems`, with
// attribution (source_url, source_id, license).
//
// Run with:  pnpm exec tsx scripts/seed-github-problems.ts  (reads DATABASE_URL)
// =====================================================================

import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import {
  parseInteractiveCodingChallenges,
  parseAwesomeInterviewQuestions,
  type ParsedProblem,
} from './parse-github-problems';
import { withVisibility } from '../lib/coding/tests';
import type { NewProblem } from '../lib/db/schema';
import {
  describeDatabase,
  openScriptDb,
  replaceProblemsForSource,
  requireDatabaseUrl,
} from './lib/db';

// ─── Config ──────────────────────────────────────────────────────────────

const DATA_DIR = path.resolve(__dirname, '..', 'data');

// license: SPDX id stored on each row. ICC is Apache-2.0 (keep its NOTICE).
// AIQ rows are links to third-party pages, so no license is claimed (T16 reviews).
const REPOS = [
  {
    name: 'interactive-coding-challenges',
    url: 'https://github.com/donnemartin/interactive-coding-challenges.git',
    localDir: path.join(DATA_DIR, 'interactive-coding-challenges'),
    license: 'Apache-2.0',
  },
  {
    name: 'awesome-interview-questions',
    url: 'https://github.com/MaximAbramchuck/awesome-interview-questions.git',
    localDir: path.join(DATA_DIR, 'awesome-interview-questions'),
    license: null,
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

  // Step 3: Replace the GitHub rows
  const toRow = (p: ParsedProblem, license: string | null): NewProblem => ({
    title: p.title,
    description: p.description,
    difficulty: p.difficulty,
    tags: p.tags,
    roles: p.roles,
    // First test is the example; the rest are hidden.
    test_cases: withVisibility(p.test_cases),
    source: 'github',
    source_id: p.external_id,
    source_url: p.url,
    license,
    solution_code: p.solution_code || null,
    language: p.language || null,
  });
  const rows: NewProblem[] = [
    ...iccProblems.map((p) => toRow(p, REPOS[0].license)),
    ...aiqProblems.map((p) => toRow(p, REPOS[1].license)),
  ];

  const url = requireDatabaseUrl();
  const { db, client } = openScriptDb(url);
  let inserted: number;
  try {
    console.log(`\nReplacing GitHub problems in ${describeDatabase(url)}...`);
    inserted = await replaceProblemsForSource(db, 'github', rows);
  } finally {
    await client.end({ timeout: 5 });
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
