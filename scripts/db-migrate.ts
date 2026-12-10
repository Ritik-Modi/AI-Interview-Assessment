// pnpm db:migrate — applies the committed migrations in drizzle/ to DATABASE_URL.

import { runMigrations } from '../lib/db/migrate';
import { describeDatabase, requireDatabaseUrl } from './lib/db';

async function main() {
  const url = requireDatabaseUrl();
  console.log(`Migrating ${describeDatabase(url)} ...`);
  await runMigrations(url);
  console.log('Migrations applied.');
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
