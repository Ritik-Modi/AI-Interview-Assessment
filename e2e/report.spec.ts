// Report v2 smoke: the rubric report page for (1) an empty interview, which
// is graded "insufficient evidence" without any model call, and (2) a stored
// report with cited claims, where the user flags a claim as wrong. The LLM
// keys are off in e2e, so the cited report is written straight to the
// database and the chat reply is stubbed in the browser.

import { expect, test, type Page } from '@playwright/test';
import { clerk } from '@clerk/testing/playwright';
import { eq } from 'drizzle-orm';
import { createDb } from '../lib/db/connection';
import { feedback, reportFlags, rubricScores, rubrics } from '../lib/db/schema';
import { RUBRICS } from '../lib/report/rubrics';
import { e2eDatabaseUrl, E2E_USER_EMAIL } from './support/env';

async function newScreen(page: Page, turns: [speaker: 'ai' | 'user', text: string][]) {
  const res = await page.request.post('/api/interviews', {
    data: { type: 'technical_screen', role: 'swe' },
  });
  expect(res.status()).toBe(201);
  const { interview } = await res.json();
  for (const [turnIndex, [speaker, text]] of turns.entries()) {
    const t = await page.request.post(`/api/interviews/${interview.id}/transcripts`, {
      data: { turnIndex, speaker, text },
    });
    expect(t.status()).toBe(201);
  }
  await page.request.patch(`/api/interviews/${interview.id}`, { data: { status: 'completed' } });
  return interview.id as string;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await clerk.signIn({ page, emailAddress: E2E_USER_EMAIL });
});

test('an empty interview gets an "insufficient evidence" report', async ({ page }) => {
  const id = await newScreen(page, [
    ['ai', 'Hi, I am Alex. Tell me about a project you built.'],
    ['user', 'hello'],
  ]);

  await page.goto(`/interview/${id}/feedback`);
  await expect(page.getByText('Technical screen rubric')).toBeVisible();
  // Hero badge + one per rubric item.
  await expect(page.getByText('Insufficient evidence', { exact: true }).first()).toBeVisible();
  await expect(page.getByLabel('Score: insufficient evidence')).toHaveCount(
    RUBRICS.technical_screen.items.length,
  );
  await expect(page.getByText('There was not enough on-topic material')).toBeVisible();
  await expect(page.getByText('Ask the interviewer about this report')).toBeVisible();
});

test('cited claims show their quote and turn, and a claim can be flagged', async ({ page }) => {
  const id = await newScreen(page, [
    ['ai', 'Tell me about a project you built.'],
    [
      'user',
      'I built a placement portal. I moved matching into a background queue with BullMQ because requests timed out.',
    ],
  ]);

  // Store a v2 report the way createReport does (no LLM in e2e).
  const rubric = RUBRICS.technical_screen;
  const { db, client } = createDb(e2eDatabaseUrl(), { max: 1 });
  try {
    await db
      .insert(rubrics)
      .values({
        id: rubric.id,
        interview_type: rubric.interviewType,
        version: rubric.version,
        title: rubric.title,
        items: rubric.items.map((i) => ({
          ...i,
          anchors: { '1': i.anchors[1], '2': i.anchors[2], '3': i.anchors[3], '4': i.anchors[4] },
        })),
      })
      .onConflictDoNothing();
    await db.insert(feedback).values({
      interview_id: id,
      rubric_id: rubric.id,
      score: 30,
      summary: 'You explained why you used a queue.',
      weak_tags: ['cs-fundamentals'],
      suggestions: ['Practise explaining deadlocks.'],
      claims_total: 1,
      claims_dropped: 0,
    });
    await db.insert(rubricScores).values(
      rubric.items.map((i) => ({
        interview_id: id,
        rubric_id: rubric.id,
        item_key: i.key,
        scored_by: i.scoredBy,
        score: i.key === 'project_depth' ? 4 : null,
        claims:
          i.key === 'project_depth'
            ? [
                {
                  kind: 'strength' as const,
                  text: 'You said why the matching moved to a queue.',
                  evidence: [
                    { ref: 'T1', quote: 'moved matching into a background queue with BullMQ' },
                  ],
                },
              ]
            : [],
      })),
    );
  } finally {
    await client.end({ timeout: 5 });
  }

  await page.route(`**/api/interviews/${id}/feedback/chat`, (route) =>
    route.fulfill({ body: 'You explained the queue in [T1].', contentType: 'text/plain' }),
  );

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/interview/${id}/feedback`);
  await expect(page.getByText('You said why the matching moved to a queue.')).toBeVisible();
  await expect(
    page.getByText('moved matching into a background queue with BullMQ', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Turn 1 · You')).toBeVisible();
  await expect(page.getByLabel('Score 4 of 4')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.getByRole('button', { name: 'This is wrong' }).click();
  await page.getByLabel('Why this claim is wrong').fill('I never said BullMQ');
  const flag = page.waitForResponse((r) => r.url().endsWith('/feedback/flags'));
  await page.getByRole('button', { name: 'Flag claim' }).click();
  expect((await flag).status()).toBe(201);
  await expect(page.getByText('Flagged for review')).toBeVisible();

  await page.getByRole('button', { name: 'Why did I get this score?' }).click();
  await expect(page.getByText('You explained the queue in [T1].')).toBeVisible();

  const { db: db2, client: client2 } = createDb(e2eDatabaseUrl(), { max: 1 });
  try {
    const rows = await db2.select().from(reportFlags).where(eq(reportFlags.interview_id, id));
    expect(rows.map((r) => [r.claim_text, r.reason])).toEqual([
      ['You said why the matching moved to a queue.', 'I never said BullMQ'],
    ]);
  } finally {
    await client2.end({ timeout: 5 });
  }

  // Reload: the flag is remembered.
  await page.reload();
  await expect(page.getByText('Flagged for review')).toBeVisible();
});
