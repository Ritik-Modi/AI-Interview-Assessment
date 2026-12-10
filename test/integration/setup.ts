// Runs before each integration test file: points the app's DB client at the
// test database and empties every table before each test.

import { afterAll, beforeEach } from 'vitest';
import { closeDb } from '@/lib/db/client';
import { closeTestDb, testDatabaseUrl, truncateAll } from './test-db';

process.env.DATABASE_URL = testDatabaseUrl();

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await closeDb();
  await closeTestDb();
});
