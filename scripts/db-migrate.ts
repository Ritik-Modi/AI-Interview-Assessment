// pnpm db:migrate — applies the committed migrations in drizzle/ to the database.
//
// Uses DATABASE_URL_UNPOOLED when set (Neon's direct host, which Neon
// recommends for schema changes), otherwise DATABASE_URL. Vercel runs this
// before `next build` (see vercel.json), so each environment migrates its own
// database: Production → the Neon `main` branch, Preview → the `preview` branch.

import { isLocalDatabaseUrl, migrationDatabaseUrl } from '../lib/db/connection';
import { runMigrations } from '../lib/db/migrate';
import { describeDatabase } from './lib/db'; // importing it also loads .env.local / .env

async function main() {
  const url = migrationDatabaseUrl();
  if (!url) {
    console.error('DATABASE_URL is not set (put it in .env.local or the environment).');
    process.exit(1);
  }
  // A Vercel build pointing at localhost means the env vars are missing or wrong.
  if (process.env.VERCEL && isLocalDatabaseUrl(url)) {
    console.error('Refusing to migrate a local database from a Vercel build. Check DATABASE_URL.');
    process.exit(1);
  }
  const env = process.env.VERCEL_ENV ? ` (Vercel ${process.env.VERCEL_ENV})` : '';
  console.log(`Migrating ${describeDatabase(url)}${env} ...`);
  await runMigrations(url);
  console.log('Migrations applied.');
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
