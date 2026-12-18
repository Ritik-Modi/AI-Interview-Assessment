// =====================================================================
// pnpm db:seed-problems — loads our original problem bank
// (scripts/problems/original-problems.json) into DATABASE_URL. Problems
// only: no dev user. Safe to re-run; rows keep their ids (see
// upsertOriginalProblems), so users' history survives.
//
// Remote databases need SEED_ALLOW_REMOTE=1, e.g. for Neon main/preview:
//   SEED_ALLOW_REMOTE=1 DATABASE_URL=<neon direct url> pnpm db:seed-problems
// =====================================================================

import { isLocalDatabaseUrl } from '../lib/db/connection';
import { describeDatabase, openScriptDb, requireDatabaseUrl } from './lib/db';
import { loadOriginalProblems, upsertOriginalProblems } from './lib/original-problems';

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
    const r = await upsertOriginalProblems(db, rows);
    console.log(
      `Seeded ${describeDatabase(url)}: ${rows.length} problems (${r.inserted} new, ${r.updated} updated, ${r.deleted} removed).`,
    );
  } finally {
    await client.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
