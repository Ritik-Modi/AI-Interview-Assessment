// Applies the committed migrations in drizzle/ to the database at `url`.
// Used by `pnpm db:migrate` and by the integration-test global setup.

import path from 'node:path';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb } from './connection';

export async function runMigrations(
  url: string,
  migrationsFolder = path.join(process.cwd(), 'drizzle'),
): Promise<void> {
  const { db, client } = createDb(url, { max: 1 });
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await client.end({ timeout: 5 });
  }
}
