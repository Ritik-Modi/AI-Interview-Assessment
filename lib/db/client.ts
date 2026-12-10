// =====================================================================
// client.ts — the app's Drizzle instance (SERVER ONLY).
//
// One pool per process, created on first use from DATABASE_URL. It is kept
// on globalThis so dev hot reloads don't open a new pool on every edit.
// Access control lives in lib/db/repo/*: every user-owned query takes a
// userId and filters by it (Clerk ids, no RLS).
// =====================================================================

import 'server-only';
import { databaseUrl } from '@/app/src/lib/env';
import { createDb, type Db, type DbHandle } from './connection';

const store = globalThis as unknown as { __interviewDb?: DbHandle };

export function getDb(): Db {
  store.__interviewDb ??= createDb(databaseUrl());
  return store.__interviewDb.db;
}

/** Close the pool. Used by tests; the app keeps it open. */
export async function closeDb(): Promise<void> {
  const handle = store.__interviewDb;
  store.__interviewDb = undefined;
  if (handle) await handle.client.end({ timeout: 5 });
}

export type { Db };
