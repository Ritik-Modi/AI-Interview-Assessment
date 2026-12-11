// =====================================================================
// connection.ts — builds a postgres-js client + Drizzle instance for a URL.
//
// No 'server-only' here so scripts (tsx) and tests can import it. App code
// should use lib/db/client.ts instead, which is server-only and reads
// DATABASE_URL.
//
// Works for local Postgres and Neon:
//   • localhost / 127.0.0.1 / ::1 → no TLS
//   • any other host → TLS required, unless the URL sets sslmode itself
//   • Neon's pooled host (*-pooler.*) → prepared statements off
// =====================================================================

import postgres from 'postgres';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from './schema';

export type Db = PostgresJsDatabase<typeof schema>;
export type DbHandle = { db: Db; client: postgres.Sql };

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLocalDatabaseUrl(url: string): boolean {
  const host = new URL(url).hostname;
  // An empty host means a Unix socket, which is local too.
  return host === '' || LOCAL_HOSTS.has(host);
}

/** Database name from a connection URL, e.g. "interview_test". */
export function databaseName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
}

/**
 * The URL migrations should use. Neon recommends a direct (unpooled)
 * connection for schema changes, and the Neon–Vercel integration exposes it
 * as DATABASE_URL_UNPOOLED. Falls back to DATABASE_URL (local, CI).
 */
export function migrationDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  return env.DATABASE_URL_UNPOOLED || env.DATABASE_URL || undefined;
}

export function createDb(url: string, options: { max?: number } = {}): DbHandle {
  const parsed = new URL(url);
  const local = isLocalDatabaseUrl(url);
  const client = postgres(url, {
    max: options.max ?? 10,
    ssl: parsed.searchParams.has('sslmode') ? undefined : local ? false : 'require',
    prepare: !parsed.hostname.includes('-pooler'),
    onnotice: () => {},
  });
  return { db: drizzle(client, { schema }), client };
}
