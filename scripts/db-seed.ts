// =====================================================================
// pnpm db:seed — dev data: one dev user and a few original problems with
// stdin/stdout test cases. Safe to re-run: it replaces its own rows only.
//
// Refuses any non-local DATABASE_URL unless SEED_ALLOW_REMOTE=1.
// =====================================================================

import { and, eq, like } from 'drizzle-orm';
import { withVisibility } from '../lib/coding/tests';
import { isLocalDatabaseUrl } from '../lib/db/connection';
import { problems, users, type NewProblem } from '../lib/db/schema';
import { describeDatabase, openScriptDb, requireDatabaseUrl } from './lib/db';

const DEV_USER = {
  id: 'user_dev_local',
  email: 'dev@localhost.test',
  full_name: 'Dev User',
  target_role: 'swe',
};

const SEED_PREFIX = 'seed/';

const SEED_PROBLEMS: NewProblem[] = (
  [
    {
      title: 'Sum of an Array',
      description:
        'The first line holds n (1 ≤ n ≤ 10^5). The second line holds n integers, each between -10^9 and 10^9. Print their sum.',
      difficulty: 'easy',
      tags: ['arrays', 'math'],
      roles: ['swe', 'backend', 'frontend'],
      test_cases: [
        { input: '3\n1 2 3\n', expected_output: '6' },
        { input: '1\n-5\n', expected_output: '-5' },
        {
          input: '4\n1000000000 1000000000 1000000000 1000000000\n',
          expected_output: '4000000000',
        },
      ],
      source_id: `${SEED_PREFIX}sum-of-an-array`,
    },
    {
      title: 'Reverse the Words',
      description:
        'One line of words separated by single spaces. Print the words in reverse order, separated by single spaces.',
      difficulty: 'easy',
      tags: ['strings'],
      roles: ['swe', 'frontend'],
      test_cases: [
        { input: 'hello world\n', expected_output: 'world hello' },
        { input: 'one\n', expected_output: 'one' },
        { input: 'a b c d\n', expected_output: 'd c b a' },
      ],
      source_id: `${SEED_PREFIX}reverse-the-words`,
    },
    {
      title: 'Balanced Brackets',
      description:
        'One line containing only the characters ()[]{} (length 1 to 10^5). Print YES if every bracket is closed in the right order, otherwise NO.',
      difficulty: 'medium',
      tags: ['stacks', 'strings'],
      roles: ['swe', 'backend'],
      test_cases: [
        { input: '([]{})\n', expected_output: 'YES' },
        { input: '([)]\n', expected_output: 'NO' },
        { input: '((\n', expected_output: 'NO' },
        { input: '{[()()]}\n', expected_output: 'YES' },
      ],
      source_id: `${SEED_PREFIX}balanced-brackets`,
    },
  ] satisfies NewProblem[]
).map((p) => ({
  ...p,
  // First two tests are examples; the rest are hidden and run on Submit only.
  test_cases: withVisibility(p.test_cases ?? [], 2),
  source: 'custom',
  original: true,
  license: null,
}));

async function main() {
  const url = requireDatabaseUrl();
  if (!isLocalDatabaseUrl(url) && process.env.SEED_ALLOW_REMOTE !== '1') {
    console.error(
      `Refusing to seed ${describeDatabase(url)}: not a local database. Set SEED_ALLOW_REMOTE=1 to override.`,
    );
    process.exit(1);
  }

  const { db, client } = openScriptDb(url);
  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(users)
        .values(DEV_USER)
        .onConflictDoUpdate({ target: users.id, set: DEV_USER });
      await tx
        .delete(problems)
        .where(and(eq(problems.source, 'custom'), like(problems.source_id, `${SEED_PREFIX}%`)));
      await tx.insert(problems).values(SEED_PROBLEMS);
    });
    console.log(
      `Seeded ${describeDatabase(url)}: user ${DEV_USER.id}, ${SEED_PROBLEMS.length} problems.`,
    );
  } finally {
    await client.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
