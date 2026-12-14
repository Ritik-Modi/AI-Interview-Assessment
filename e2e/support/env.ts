// Shared settings for the Playwright smoke test (config, global setup, spec).
// Reads .env.local for the Clerk dev keys and the local DATABASE_URL; nothing
// here is ever used against a remote database or a production Clerk instance.

import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';

const ROOT = path.resolve(__dirname, '../..');

function envLocal(): Record<string, string> {
  const file = path.join(ROOT, '.env.local');
  return fs.existsSync(file) ? parse(fs.readFileSync(file)) : {};
}

const local = envLocal();
const read = (key: string): string | undefined => process.env[key] || local[key] || undefined;

export const E2E_PORT = Number(process.env.E2E_PORT || 3100);
export const E2E_PISTON_PORT = Number(process.env.E2E_PISTON_PORT || 2100);
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;

/** A Clerk test address: `+clerk_test` emails never receive real mail. */
export const E2E_USER_EMAIL = process.env.E2E_CLERK_USER_EMAIL || 'e2e+clerk_test@example.com';

/** Fixed id of the seeded smoke problem (see global-setup.ts). */
export const E2E_PROBLEM_ID = '00000000-0000-4000-8000-00000000e2e1';

export function clerkKeys(): { publishableKey: string; secretKey: string } {
  const publishableKey = read('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY');
  const secretKey = read('CLERK_SECRET_KEY');
  if (!publishableKey || !secretKey) {
    throw new Error('e2e: NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY are required');
  }
  if (!publishableKey.startsWith('pk_test_') || !secretKey.startsWith('sk_test_')) {
    throw new Error('e2e: refusing to run against a non-development Clerk instance');
  }
  return { publishableKey, secretKey };
}

/**
 * E2E_DATABASE_URL, else DATABASE_URL with the database renamed to
 * interview_e2e. Must be local and end in _e2e, because setup writes to it.
 */
export function e2eDatabaseUrl(): string {
  const explicit = process.env.E2E_DATABASE_URL;
  let url: URL;
  if (explicit) {
    url = new URL(explicit);
  } else {
    const base = read('DATABASE_URL');
    if (!base) throw new Error('e2e: set E2E_DATABASE_URL or DATABASE_URL');
    url = new URL(base);
    url.pathname = '/interview_e2e';
  }
  if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new Error(`e2e: database host must be local, got ${url.hostname}`);
  }
  if (!url.pathname.endsWith('_e2e')) {
    throw new Error('e2e: database name must end in _e2e');
  }
  return url.toString();
}
