// Shared setup for scripts run with tsx: loads .env.local then .env (values
// already in the environment win), and opens a Drizzle connection from
// DATABASE_URL. Uses the non-server-only factory in lib/db/connection.ts.

import path from 'node:path';
import dotenv from 'dotenv';
import { eq } from 'drizzle-orm';
import { createDb, type DbHandle } from '../../lib/db/connection';
import { problems, type NewProblem } from '../../lib/db/schema';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true });
dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true });

export function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set (put it in .env.local or the environment).');
    process.exit(1);
  }
  return url;
}

/** Host and database name only, for log lines. Never prints credentials. */
export function describeDatabase(url: string): string {
  const u = new URL(url);
  return `${u.hostname}${u.port ? `:${u.port}` : ''}${u.pathname}`;
}

export function openScriptDb(url = requireDatabaseUrl()): DbHandle {
  return createDb(url, { max: 2 });
}

/**
 * Replaces every problem from `source` with `rows`, in one transaction so a
 * failed run leaves the old rows in place. Returns the number inserted.
 */
export async function replaceProblemsForSource(
  db: DbHandle['db'],
  source: string,
  rows: NewProblem[],
  batchSize = 500,
): Promise<number> {
  return db.transaction(async (tx) => {
    await tx.delete(problems).where(eq(problems.source, source));
    let inserted = 0;
    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      await tx.insert(problems).values(batch);
      inserted += batch.length;
      console.log(`  ${inserted}/${rows.length} inserted`);
    }
    return inserted;
  });
}
