// Smoke test: sign in as the Clerk test user → start a coding session →
// run code against the stubbed executor and see the stored tests pass.
//
// Real: Clerk sign-in, /api/interviews (creates the users row and the
// interview), /api/problems/execute (loads the tests from Postgres, judges
// through the executor path). Stubbed: problem selection (it needs OpenAI
// embeddings) returns the seeded problem, and the executor is a local fake
// Piston.

import { expect, test } from '@playwright/test';
import { clerk } from '@clerk/testing/playwright';
import { E2E_PROBLEM_ID, E2E_USER_EMAIL } from './support/env';

const PROBLEM = {
  id: E2E_PROBLEM_ID,
  source: 'custom',
  title: 'E2E: Sum of two numbers',
  difficulty: 'easy',
  tags: ['math'],
  description: 'Read two integers a and b on one line and print a + b.',
  url: '',
};

test('sign in, start a coding session and run code', async ({ page }) => {
  await page.route('**/api/problems/select', (route) =>
    route.fulfill({ json: { problems: [PROBLEM], count: 1, resumeBased: false } }),
  );

  await page.goto('/');
  await clerk.signIn({ page, emailAddress: E2E_USER_EMAIL });

  await page.goto('/coding');
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page).toHaveURL(/\/coding\/session\?.*interviewId=/);
  await expect(page.getByText(PROBLEM.title).first()).toBeVisible();

  // Monaco: focus the editor, then insert text directly (no auto-close).
  const editor = page.locator('.monaco-editor').first();
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.insertText('print(sum(map(int, input().split())))');

  const run = page.waitForResponse(
    (r) => r.url().endsWith('/api/problems/execute') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  expect((await run).status()).toBe(200);
  await expect(page.getByText('Tests: 2/2 passed')).toBeVisible();
});
