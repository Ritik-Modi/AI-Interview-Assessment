// Smoke test: sign in as the Clerk test user → start a coding session →
// run code against the stubbed executor and see the visible tests pass →
// submit and see the hidden test graded without its data.
//
// Real: Clerk sign-in, /api/interviews (creates the users row and the
// interview), /api/problems/execute (loads the visible tests from Postgres,
// judges through the executor path), /api/problems/evaluate (all tests; the
// LLM keys are off, so review notes are null and the score is the judge's). Stubbed: problem selection (it needs OpenAI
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
  examples: [
    { input: '1 2', output: '3' },
    { input: '10 -4', output: '6' },
  ],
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

  // Submit: the server loads the problem by id and runs the hidden test too.
  const submit = page.waitForResponse(
    (r) => r.url().endsWith('/api/problems/evaluate') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  const res = await submit;
  expect(res.status()).toBe(200);
  const sent = res.request().postDataJSON();
  expect(Object.keys(sent).sort()).toEqual(['code', 'interviewId', 'language', 'problemId']);
  // The hidden test's input is '-7 7'; it must not appear in the response.
  expect(await res.text()).not.toContain('-7 7');

  await expect(page.getByText('Evaluation — Score: 100/100')).toBeVisible();
  await expect(page.getByText('All tests: 3/3 passed (1 hidden)')).toBeVisible();
  await expect(page.getByText('Hidden test 3')).toBeVisible();
});
