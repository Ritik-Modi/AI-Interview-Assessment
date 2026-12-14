// Playwright global setup for the smoke test:
//   1. create + migrate the local interview_e2e database and seed one problem
//      with stdin/stdout tests;
//   2. fetch a Clerk testing token (bypasses bot protection on the dev instance);
//   3. make sure the Clerk test user exists on the dev instance.

import { createClerkClient } from '@clerk/backend';
import { clerkSetup } from '@clerk/testing/playwright';
import postgres from 'postgres';
import { sql } from 'drizzle-orm';
import { createDb } from '../lib/db/connection';
import { runMigrations } from '../lib/db/migrate';
import { problems } from '../lib/db/schema';
import { clerkKeys, e2eDatabaseUrl, E2E_PROBLEM_ID, E2E_USER_EMAIL } from './support/env';

async function prepareDatabase(url: string): Promise<void> {
  const name = new URL(url).pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const pg = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await pg`select 1 from pg_database where datname = ${name}`;
    if (!row) await pg.unsafe(`create database "${name}"`);
  } finally {
    await pg.end({ timeout: 5 });
  }

  await runMigrations(url);

  const { db, client } = createDb(url, { max: 1 });
  try {
    // Fresh state each run: the smoke problem, no users or interviews.
    await db.execute(sql`truncate users, problems restart identity cascade`);
    await db.insert(problems).values({
      id: E2E_PROBLEM_ID,
      title: 'E2E: Sum of two numbers',
      description: 'Read two integers a and b on one line and print a + b.',
      difficulty: 'easy',
      tags: ['math'],
      // Two visible tests (Run) and one hidden test (Submit only).
      test_cases: [
        { input: '1 2', expected_output: '3', hidden: false },
        { input: '10 -4', expected_output: '6', hidden: false },
        { input: '-7 7', expected_output: '0', hidden: true },
      ],
      source: 'custom',
      original: true,
    });
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function ensureClerkUser(secretKey: string): Promise<void> {
  const clerk = createClerkClient({ secretKey });
  const existing = await clerk.users.getUserList({ emailAddress: [E2E_USER_EMAIL] });
  if (existing.data.length > 0) return;
  await clerk.users.createUser({
    emailAddress: [E2E_USER_EMAIL],
    firstName: 'E2E',
    lastName: 'Smoke',
    skipPasswordRequirement: true,
  });
}

export default async function globalSetup(): Promise<void> {
  const { publishableKey, secretKey } = clerkKeys();
  await prepareDatabase(e2eDatabaseUrl());
  await clerkSetup({ publishableKey, secretKey });
  await ensureClerkUser(secretKey);
}
