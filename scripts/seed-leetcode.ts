import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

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

  const rows = allProblems.map((p) => ({
    title: p.title,
    description: `Solve "${p.title}" on LeetCode. Tags: ${p.topicTags.map((t) => t.name).join(', ')}.`,
    difficulty: normalizeDifficulty(p.difficulty),
    tags: p.topicTags.map((t) => t.name),
    roles: ['swe', 'backend', 'frontend'],
    test_cases: [] as unknown[],
    source: 'leetcode',
  }));

  console.log('Clearing existing LeetCode problems from DB...');
  const { error: deleteError } = await supabase
    .from('problems')
    .delete()
    .eq('source', 'leetcode');

  if (deleteError) {
    throw new Error(`Failed to clear old problems: ${deleteError.message}`);
  }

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

  console.log(`\nDone! Inserted ${inserted} LeetCode problems into the database.`);
  console.log(`  Easy:   ${rows.filter((r) => r.difficulty === 'easy').length}`);
  console.log(`  Medium: ${rows.filter((r) => r.difficulty === 'medium').length}`);
  console.log(`  Hard:   ${rows.filter((r) => r.difficulty === 'hard').length}`);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
