// =====================================================================
// seed-leetcode.ts — LeetCode problem metadata via alfa-leetcode-api.
//
// Stores titles, tags, difficulty and links only, never statements
// (plan §7.5; T16 decides whether this stays). Replaces the 'leetcode' rows.
//
// Run with:  pnpm exec tsx scripts/seed-leetcode.ts  (reads DATABASE_URL)
// =====================================================================

import type { NewProblem } from '../lib/db/schema';
import {
  describeDatabase,
  openScriptDb,
  replaceProblemsForSource,
  requireDatabaseUrl,
} from './lib/db';

const BASE_URL = 'https://alfa-leetcode-api.onrender.com';
const PROBLEMS_PER_PAGE = 50;
const TOTAL_TO_FETCH = 500;
const REQUEST_DELAY_MS = 1500;

type ProblemDifficulty = 'easy' | 'medium' | 'hard';

interface LCListItem {
  title: string;
  titleSlug: string;
  difficulty: string;
  topicTags: { name: string; id: string; slug: string }[];
  isPaidOnly: boolean;
  questionFrontendId: string;
}

interface LCListResponse {
  totalQuestions: number;
  count: number;
  problemsetQuestionList: LCListItem[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeDifficulty(d: string): ProblemDifficulty {
  const lower = d.toLowerCase();
  if (lower === 'easy') return 'easy';
  if (lower === 'hard') return 'hard';
  return 'medium';
}

async function main() {
  console.log('Fetching LeetCode problems via alfa-leetcode-api...');

  const allProblems: LCListItem[] = [];

  for (let skip = 0; skip < TOTAL_TO_FETCH; skip += PROBLEMS_PER_PAGE) {
    const url = `${BASE_URL}/problems?limit=${PROBLEMS_PER_PAGE}&skip=${skip}`;
    console.log(`  Fetching page at offset ${skip}...`);

    const res = await fetch(url);
    if (!res.ok) {
      console.error(`  API returned ${res.status} at offset ${skip}, stopping.`);
      break;
    }

    const data: LCListResponse = await res.json();
    if (!data.problemsetQuestionList || data.problemsetQuestionList.length === 0) {
      console.log('  No more problems returned, stopping.');
      break;
    }

    const free = data.problemsetQuestionList.filter((p) => !p.isPaidOnly);
    allProblems.push(...free);
    console.log(`  Got ${free.length} free problems (${allProblems.length} total)`);

    await sleep(REQUEST_DELAY_MS);
  }

  console.log(`Fetched ${allProblems.length} free LeetCode problems`);

  const rows: NewProblem[] = allProblems.map((p) => ({
    title: p.title,
    description: `Solve "${p.title}" on LeetCode. Tags: ${p.topicTags.map((t) => t.name).join(', ')}.`,
    difficulty: normalizeDifficulty(p.difficulty),
    tags: p.topicTags.map((t) => t.name),
    roles: ['swe', 'backend', 'frontend'],
    test_cases: [],
    source: 'leetcode',
    source_id: p.titleSlug,
    source_url: `https://leetcode.com/problems/${p.titleSlug}/`,
  }));

  const url = requireDatabaseUrl();
  const { db, client } = openScriptDb(url);
  let inserted: number;
  try {
    console.log(`Replacing LeetCode problems in ${describeDatabase(url)}...`);
    inserted = await replaceProblemsForSource(db, 'leetcode', rows);
  } finally {
    await client.end({ timeout: 5 });
  }

  console.log(`\nDone! Inserted ${inserted} LeetCode problems into the database.`);
  console.log(`  Easy:   ${rows.filter((r) => r.difficulty === 'easy').length}`);
  console.log(`  Medium: ${rows.filter((r) => r.difficulty === 'medium').length}`);
  console.log(`  Hard:   ${rows.filter((r) => r.difficulty === 'hard').length}`);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
