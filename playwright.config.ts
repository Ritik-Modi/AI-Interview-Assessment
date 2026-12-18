// Playwright smoke test (pnpm test:e2e). See docs/NOTES.md → "E2E smoke".
//
// Starts its own stub executor and its own `next dev` on port 3100 with a
// separate build folder (.next-e2e), the local interview_e2e database, and
// Sentry, PostHog, the remote executor and the LLM keys switched off.

import { defineConfig, devices } from '@playwright/test';
import { E2E_BASE_URL, E2E_PISTON_PORT, E2E_PORT, e2eDatabaseUrl } from './e2e/support/env';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // The first request compiles each page in dev mode.
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: E2E_BASE_URL,
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: [
    {
      command: 'pnpm exec tsx e2e/support/stub-executor.ts',
      wait: { stdout: /stub executor at/ },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: `pnpm exec next dev --port ${E2E_PORT}`,
      url: E2E_BASE_URL,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        NEXT_DIST_DIR: '.next-e2e',
        DATABASE_URL: e2eDatabaseUrl(),
        PISTON_URL: `http://127.0.0.1:${E2E_PISTON_PORT}/api/v2`,
        // Present but empty, so .env.local can't switch these on.
        EXECUTOR_URL: '',
        EXECUTOR_SECRET: '',
        NEXT_PUBLIC_SENTRY_DSN: '',
        NEXT_PUBLIC_POSTHOG_KEY: '',
        OPENAI_API_KEY: '',
        ANTHROPIC_API_KEY: '',
        GROQ_API_KEY: '',
        GOOGLE_GENERATIVE_AI_API_KEY: '',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
});
