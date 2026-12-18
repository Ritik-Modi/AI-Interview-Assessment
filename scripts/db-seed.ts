// =====================================================================
// pnpm db:seed — dev data: one dev user plus our original problem bank
// (scripts/problems/original-problems.json). Safe to re-run.
//
// Refuses any non-local DATABASE_URL unless SEED_ALLOW_REMOTE=1.
// =====================================================================

import { isLocalDatabaseUrl } from '../lib/db/connection';
import { users } from '../lib/db/schema';
import { describeDatabase, openScriptDb, requireDatabaseUrl } from './lib/db';
import { loadOriginalProblems, upsertOriginalProblems } from './lib/original-problems';

const DEV_USER = {
  id: 'user_dev_local',
  email: 'dev@localhost.test',
  full_name: 'Dev User',
  target_role: 'swe',
};

async function main() {
  const url = requireDatabaseUrl();
  if (!isLocalDatabaseUrl(url) && process.env.SEED_ALLOW_REMOTE !== '1') {
    console.error(
      `Refusing to seed ${describeDatabase(url)}: not a local database. Set SEED_ALLOW_REMOTE=1 to override.`,
    );
    process.exit(1);
  }

  const rows = loadOriginalProblems();
  const { db, client } = openScriptDb(url);
  try {
    await db.insert(users).values(DEV_USER).onConflictDoUpdate({ target: users.id, set: DEV_USER });
    await upsertOriginalProblems(db, rows);
    console.log(`Seeded ${describeDatabase(url)}: user ${DEV_USER.id}, ${rows.length} problems.`);
  } finally {
    await client.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
