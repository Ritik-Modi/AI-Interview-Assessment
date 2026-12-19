// Browser smoke test of the voice session page (T12): signs in the Clerk
// test user on the dev server, picks a voice and the warm-up on the setup
// page, and runs a short interview in headless Chrome with a fake mic that
// plays a pre-rendered answer (macOS `say`). Checks the greeting caption,
// the warm-up badge, the candidate's caption, a reply, "Type instead",
// "Repeat question", a reload (rejoin), the ?legacy=1 page,
// the heard-latency rows and ending to the feedback page.
//
//   1. pnpm dev   and   pnpm agent:dev   (both on .env.local, local database)
//   2. pnpm voice:browser-smoke [--yes] [--headed]
//
// Uses the Clerk dev instance (test user e2e+clerk_test@example.com),
// LiveKit Cloud, ElevenLabs and the interview model, like voice:smoke.
// Deletes the interview it made at the end. Screenshot: /tmp/voice-session.png.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClerkClient } from '@clerk/backend';
import { clerk, clerkSetup } from '@clerk/testing/playwright';
import { chromium, type Page } from '@playwright/test';
import { and, eq } from 'drizzle-orm';
import { closeDb, getDb } from '@/lib/db/client';
import { isLocalDatabaseUrl } from '@/lib/db/connection';
import { getTranscript } from '@/lib/db/repo/interviews';
import { interviews, voiceHeardGaps } from '@/lib/db/schema';

const BASE = process.env.VOICE_SMOKE_BASE_URL || 'http://localhost:3000';
const EMAIL = process.env.E2E_CLERK_USER_EMAIL || 'e2e+clerk_test@example.com';
const ANSWER =
  'Hi. I am doing well, thanks. I have been building a placement portal with Next.js this week.';
const TYPED = 'I mostly worked on the backend and the database schema.';

/** Fake mic file: 18 s of silence (the greeting), the answer, then 45 s of silence. Chrome loops it. */
function micFile(dir: string): string {
  const aiff = path.join(dir, 'answer.aiff');
  const speech = path.join(dir, 'answer.wav');
  execFileSync('say', ['-v', 'Rishi', '-o', aiff, ANSWER]);
  execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@48000', '-c', '1', aiff, speech]);
  const pcm = fs.readFileSync(speech).subarray(44); // canonical header from afconvert
  const rate = 48000;
  const silence = (s: number) => Buffer.alloc(rate * 2 * s);
  const data = Buffer.concat([silence(18), pcm, silence(45)]);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  const file = path.join(dir, 'mic.wav');
  fs.writeFileSync(file, Buffer.concat([header, data]));
  return file;
}

/** Waits for the interviewer to be listening again; a timeout fails the next check instead. */
async function listening(page: Page): Promise<void> {
  await page
    .getByRole('status')
    .filter({ hasText: 'Listening' })
    .waitFor({ timeout: 30_000 })
    .catch(async () => {
      const status = await page
        .getByRole('status')
        .first()
        .textContent()
        .catch(() => '?');
      console.log(`  (still not listening after 30 s; status: ${status})`);
      await page.screenshot({ path: '/tmp/voice-session-stuck.png' }).catch(() => {});
    });
}

const bubbles = (page: Page, who: 'Interviewer' | 'You' | 'You (typed)') =>
  page
    .getByRole('complementary', { name: 'Live transcript' })
    .locator('span', { hasText: new RegExp(`^${who.replace(/[()]/g, '\\$&')}$`) });

async function main() {
  if (!isLocalDatabaseUrl(process.env.DATABASE_URL ?? '')) {
    throw new Error('voice:browser-smoke only runs against a local DATABASE_URL');
  }
  console.log(
    'Runs a ~2 minute voice interview in headless Chrome against the dev server and worker\n' +
      '(LiveKit Cloud, ElevenLabs, the interview model).',
  );
  if (!process.argv.includes('--yes')) {
    console.log('Re-run with --yes to go ahead.');
    return;
  }

  const secretKey = process.env.CLERK_SECRET_KEY ?? '';
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '';
  if (!secretKey.startsWith('sk_test_') || !publishableKey.startsWith('pk_test_')) {
    throw new Error('needs the Clerk development keys in .env.local');
  }
  await clerkSetup({ publishableKey, secretKey });
  const cc = createClerkClient({ secretKey });
  if (!(await cc.users.getUserList({ emailAddress: [EMAIL] })).data.length) {
    await cc.users.createUser({ emailAddress: [EMAIL], firstName: 'E2E', lastName: 'Smoke' });
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-browser-'));
  const browser = await chromium.launch({
    headless: !process.argv.includes('--headed'),
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${micFile(dir)}`,
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  const context = await browser.newContext({
    viewport: { width: 1360, height: 900 },
    permissions: ['microphone'],
  });
  const page = await context.newPage();
  if (process.argv.includes('--console')) {
    page.on('console', (m) => console.log(`  [browser ${m.type()}] ${m.text().slice(0, 300)}`));
  }
  const checks: [string, boolean, string][] = [];
  const check = async (name: string, run: () => Promise<string>) => {
    try {
      checks.push([name, true, await run()]);
    } catch (err) {
      checks.push([name, false, (err as Error).message.split('\n')[0]]);
    }
  };
  let interviewId: string | null = null;

  try {
    await page.goto(BASE);
    await clerk.signIn({ page, emailAddress: EMAIL });
    await page.goto(`${BASE}/interview`);
    await page.getByRole('radio', { name: /Tripti/ }).click();
    await page.getByRole('switch', { name: /warm-up/ }).click();
    await page.getByRole('button', { name: /Start session/ }).click();
    await page.waitForURL(/\/interview\/session\?/, { timeout: 30_000 });
    interviewId = new URL(page.url()).searchParams.get('interviewId');
    const t0 = Date.now();

    await check('greeting caption', async () => {
      await bubbles(page, 'Interviewer').first().waitFor({ timeout: 45_000 });
      return `${Date.now() - t0} ms after the page opened`;
    });
    await check('warm-up badge', async () => {
      await page.getByText('Warm-up · not scored').waitFor({ timeout: 10_000 });
      return 'shown';
    });
    await check('candidate caption from the mic', async () => {
      await bubbles(page, 'You').first().waitFor({ timeout: 40_000 });
      return 'shown';
    });
    await check('reply to the spoken answer', async () => {
      await bubbles(page, 'Interviewer').nth(1).waitFor({ timeout: 20_000 });
      return 'shown';
    });
    await listening(page);

    await check('type instead', async () => {
      const before = await bubbles(page, 'Interviewer').count();
      await page.getByRole('button', { name: 'Type instead' }).click();
      await page.getByRole('textbox', { name: 'Type your answer' }).fill(TYPED);
      await page.keyboard.press('Enter');
      await bubbles(page, 'You (typed)').first().waitFor({ timeout: 5_000 });
      await bubbles(page, 'Interviewer').nth(before).waitFor({ timeout: 20_000 });
      return 'typed answer shown and answered';
    });
    await listening(page);

    await check('repeat question', async () => {
      await page.getByRole('button', { name: /Repeat/ }).click();
      await page
        .getByRole('status')
        .filter({ hasText: 'Interviewer is speaking' })
        .waitFor({ timeout: 10_000 });
      return 'interviewer spoke again';
    });
    await listening(page);
    await page.screenshot({ path: '/tmp/voice-session.png' });

    await check('reload carries on from the saved turns', async () => {
      const saved = await bubbles(page, 'Interviewer').count();
      await page.reload();
      const back = Date.now();
      // The saved transcript comes back, and a fresh worker replays the last line.
      await page
        .getByRole('status')
        .filter({ hasText: 'Interviewer is speaking' })
        .waitFor({ timeout: 60_000 });
      const shown = await bubbles(page, 'Interviewer').count();
      if (shown < saved - 1) throw new Error(`only ${shown} of ${saved} interviewer turns shown`);
      return `replay ${Date.now() - back} ms after the reload, ${shown} interviewer turns shown`;
    });
    await listening(page);

    await check('legacy flow behind ?legacy=1', async () => {
      const legacy = await context.newPage();
      await legacy.goto(`${page.url()}&legacy=1`);
      await legacy
        .getByRole('button', { name: /Done speaking/ })
        .first()
        .waitFor({ timeout: 30_000 });
      await legacy.close();
      return 'Done speaking button shown';
    });

    await check('end goes to the feedback page', async () => {
      await page.getByRole('button', { name: 'End', exact: true }).click();
      await page
        .getByRole('button', { name: /End interview/ })
        .last()
        .click();
      await page.waitForURL(/\/feedback/, { timeout: 20_000 });
      return 'feedback page';
    });
  } finally {
    await browser.close();
  }

  if (interviewId) {
    const db = getDb();
    const [row] = await db.select().from(interviews).where(eq(interviews.id, interviewId));
    const gaps = await db
      .select({ ms: voiceHeardGaps.heard_ms })
      .from(voiceHeardGaps)
      .where(and(eq(voiceHeardGaps.interview_id, interviewId)));
    const transcript = row ? await getTranscript(row.user_id, interviewId) : [];
    checks.push(['voice saved', row?.voice === 'tripti', String(row?.voice)]);
    checks.push(['warm-up saved', row?.warm_up === true, String(row?.warm_up)]);
    checks.push([
      'warm-up phase in the plan',
      row?.context_pack?.plan.phases[0]?.kind === 'warm_up',
      String(row?.context_pack?.plan.phases[0]?.kind),
    ]);
    checks.push([
      'heard latency recorded',
      gaps.length >= 1,
      gaps.map((g) => `${g.ms} ms`).join(', ') || 'none',
    ]);
    console.log('\nTranscript:');
    for (const t of transcript) console.log(`  ${t.turn_index} ${t.speaker}: ${t.text}`);
    await db.delete(interviews).where(eq(interviews.id, interviewId));
  }

  console.log('\nChecks:');
  for (const [name, ok, detail] of checks) {
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name} (${detail})`);
  }
  console.log('Screenshot: /tmp/voice-session.png');
  fs.rmSync(dir, { recursive: true, force: true });
  await closeDb();
  process.exitCode = checks.every(([, ok]) => ok) ? 0 : 1;
}

main().catch(async (err) => {
  console.error(err);
  await closeDb().catch(() => {});
  process.exit(1);
});
