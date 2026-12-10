// Helpers for integration tests. The guard refuses any database whose name
// doesn't end in "_test", so a stray DATABASE_URL can never be truncated.

import { sql } from 'drizzle-orm';
import { createDb, databaseName, type DbHandle } from '@/lib/db/connection';

export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is not set');
  const name = databaseName(url);
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to run integration tests on "${name}": the name must end in _test`);
  }
  return url;
}

let handle: DbHandle | undefined;

/** A direct connection for test setup and assertions (bypasses the repo layer). */
export function testDb(): DbHandle['db'] {
  handle ??= createDb(testDatabaseUrl(), { max: 2 });
  return handle.db;
}

export async function closeTestDb(): Promise<void> {
  await handle?.client.end({ timeout: 5 });
  handle = undefined;
}

/** Empties every table in the public schema (migration bookkeeping lives in "drizzle"). */
export async function truncateAll(): Promise<void> {
  const db = testDb();
  const rows = await db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public'`,
  );
  if (rows.length === 0) return;
  const tables = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await db.execute(sql.raw(`truncate table ${tables} restart identity cascade`));
}
