// Runs once per `vitest run`: checks the database name, then applies the
// migrations in drizzle/.

import { runMigrations } from '@/lib/db/migrate';
import { testDatabaseUrl } from './test-db';

export default async function setup(): Promise<void> {
  await runMigrations(testDatabaseUrl());
}
