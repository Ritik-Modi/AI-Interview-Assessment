// Rubric reports against a real database: saving through the service with a
// mock model, the stored view, claim flags, and "A cannot read or write B".

import { beforeEach, describe, expect, it } from 'vitest';
import { feedback, reportFlags, reportRatings, rubricScores, rubrics } from '@/lib/db/schema';
import { createReport, reportPayload } from '@/lib/report/service';
import { RUBRICS } from '@/lib/report/rubrics';
import { strongScreen } from '@/test/fixtures/report-transcripts';
import { makeInterview, makeProblem, makeUser } from '@/test/integration/fixtures';
import { testDb } from '@/test/integration/test-db';
import { mockJsonModel } from '@/test/mock-model';
import { getInterview, insertCodeSubmission, insertTranscriptTurn } from './interviews';
import { flagClaim, getRating, getReport, rateReport, saveReport } from './reports';

const A = 'user_a';
const B = 'user_b';

const modelReply = {
  items: [
    {
      key: 'project_depth',
      score: 4,
      claims: [
        {
          kind: 'strength',
          text: 'You moved matching to a queue and said why.',
          evidence: [{ ref: 'T2', quote: 'moved matching into a background queue with BullMQ' }],
        },
        {
          kind: 'strength',
          text: 'Invented claim.',
          evidence: [{ ref: 'T2', quote: 'I load tested it with k6' }],
        },
      ],
    },
    {
      key: 'technical_accuracy',
      score: 3,
      claims: [
        {
          kind: 'weakness',
          text: 'You did not mention lock ordering.',
          evidence: [{ ref: 'T6', quote: 'Postgres detects it and aborts one' }],
        },
      ],
    },
  ],
  summary: 'Good project depth.',
  suggestions: ['Read about lock ordering.'],
  weak_tags: ['deadlocks'],
};

async function screenFor(userId: string) {
  const interview = await makeInterview(userId, 'technical_screen');
  for (const t of strongScreen) {
    await insertTranscriptTurn(userId, { interview_id: interview.id, ...t });
  }
  return interview;
}

describe('createReport + reportPayload', () => {
  beforeEach(async () => {
    await makeUser(A);
    await makeUser(B);
  });

  it('stores verified claims, item scores and the computed total', async () => {
    const interview = await screenFor(A);
    const saved = await createReport(A, interview, { model: mockJsonModel(modelReply) });
    expect(saved?.feedback).toMatchObject({
      rubric_id: 'technical_screen.v1',
      // (3·1 + 3·2/3) / 10 = 0.5
      score: 50,
      insufficient_evidence: false,
      claims_total: 3,
      claims_dropped: 1,
      weak_tags: ['deadlocks'],
      strengths: ['You moved matching to a queue and said why.'],
      weaknesses: ['You did not mention lock ordering.'],
      model: 'mock:report-model',
    });
    expect(saved?.scores.map((s) => [s.item_key, s.score])).toEqual([
      ['project_depth', 4],
      ['technical_accuracy', 3],
      ['problem_solving', null],
      ['communication', null],
    ]);
    expect((await getInterview(A, interview.id))?.score).toBe(50);
    expect(await testDb().$count(rubrics)).toBe(1);

    const payload = await reportPayload(A, interview.id);
    const item = payload?.report?.items.find((i) => i.key === 'project_depth');
    expect(item?.claims).toEqual([
      {
        index: 0,
        kind: 'strength',
        text: 'You moved matching to a queue and said why.',
        flagged: false,
        evidence: [{ ref: 'T2', quote: 'moved matching into a background queue with BullMQ' }],
      },
    ]);
    expect(payload?.report?.excerpts.T2.text).toContain('placement portal');
    expect(payload?.report?.excerpts.T6.source).toBe('candidate');
    expect(Object.keys(payload?.report?.excerpts ?? {})).toEqual(['T2', 'T6']);
  });

  it('a second save for the same interview keeps the first report', async () => {
    const interview = await screenFor(A);
    await createReport(A, interview, { model: mockJsonModel(modelReply) });
    const again = await saveReport(
      A,
      { interview_id: interview.id, rubric_id: 'technical_screen.v1', score: 99 },
      [{ item_key: 'project_depth', score: 1, scored_by: 'model', claims: [] }],
    );
    expect(again?.feedback.score).toBe(50);
    expect(await testDb().$count(rubricScores)).toBe(4);
  });

  it('coding round: correctness comes from Submit, not Run', async () => {
    const interview = await makeInterview(A, 'coding');
    const problem = await makeProblem({ title: 'Echo' });
    const base = { interview_id: interview.id, problem_id: problem.id, language: 'python' };
    await insertCodeSubmission(A, {
      ...base,
      kind: 'submit',
      code: 'print(0)',
      tests_passed: 1,
      tests_total: 2,
    });
    await insertCodeSubmission(A, {
      ...base,
      kind: 'run',
      code: 'print(1)',
      stdout: '1',
      tests_passed: 2,
      tests_total: 2,
    });
    const model = mockJsonModel({ items: [], summary: '', suggestions: [], weak_tags: [] });
    const saved = await createReport(A, interview, { model });
    const correctness = saved?.scores.find((s) => s.item_key === 'correctness');
    expect(correctness).toMatchObject({ score: 2, scored_by: 'judge' });
    expect(correctness?.claims[0].text).toBe('Your submission for Echo passed 1 of 2 tests.');
  });

  it('coding round with no transcript: the report shows each problem from the submissions', async () => {
    const interview = await makeInterview(A, 'coding');
    const problem = await makeProblem({ title: 'Echo' });
    const base = { interview_id: interview.id, problem_id: problem.id, language: 'python' };
    for (const passed of [0, 1, 2]) {
      await insertCodeSubmission(A, {
        ...base,
        kind: 'run',
        code: 'print(input())',
        tests_passed: passed,
        tests_total: 2,
      });
    }
    await insertCodeSubmission(A, {
      ...base,
      kind: 'submit',
      code: 'print(input())',
      tests_passed: 4,
      tests_total: 4,
      eval_summary: 'Reads and echoes the input; fine.',
    });
    const model = mockJsonModel({ items: [], summary: '', suggestions: [], weak_tags: [] });
    await createReport(A, interview, { model });
    const payload = await reportPayload(A, interview.id);
    expect(payload?.feedback.summary).toContain('Echo: your submission passed 4 of 4 tests');
    expect(payload?.feedback.score).toBeGreaterThan(0);
    expect(payload?.report?.problems).toEqual([
      {
        ref: 'S1',
        title: 'Echo',
        language: 'python',
        submitted: true,
        testsPassed: 4,
        testsTotal: 4,
        runs: 3,
        submits: 1,
        reviewNotes: 'Reads and echoes the input; fine.',
      },
    ]);
  });

  it('technical screen: no code results in the report', async () => {
    const interview = await screenFor(A);
    await createReport(A, interview, { model: mockJsonModel(modelReply) });
    const payload = await reportPayload(A, interview.id);
    expect(payload?.report?.problems).toEqual([]);
    expect(payload?.feedback.summary).toBe('Good project depth.');
  });

  it('flags a claim once, keeping the claim text; updates the reason on a repeat', async () => {
    const interview = await screenFor(A);
    const saved = await createReport(A, interview, { model: mockJsonModel(modelReply) });
    const score = saved!.scores.find((s) => s.item_key === 'project_depth')!;

    const flag = await flagClaim(A, interview.id, { rubricScoreId: score.id, claimIndex: 0 });
    expect(flag).toMatchObject({
      claim_text: 'You moved matching to a queue and said why.',
      reason: null,
    });
    await flagClaim(A, interview.id, {
      rubricScoreId: score.id,
      claimIndex: 0,
      reason: 'I never said BullMQ',
    });
    expect(await testDb().$count(reportFlags)).toBe(1);
    expect((await getReport(A, interview.id))?.flags[0].reason).toBe('I never said BullMQ');

    const payload = await reportPayload(A, interview.id);
    expect(payload?.report?.items.find((i) => i.key === 'project_depth')?.claims[0].flagged).toBe(
      true,
    );

    // Out of range or a score from another item of nobody's: null.
    expect(await flagClaim(A, interview.id, { rubricScoreId: score.id, claimIndex: 5 })).toBeNull();
  });

  describe('ownership', () => {
    it('A cannot read B’s report', async () => {
      const bInterview = await screenFor(B);
      await createReport(B, bInterview, { model: mockJsonModel(modelReply) });
      expect(await getReport(A, bInterview.id)).toBeNull();
      expect(await reportPayload(A, bInterview.id)).toBeNull();
      expect(await getReport(B, bInterview.id)).not.toBeNull();
    });

    it('A cannot write a report for B’s interview', async () => {
      const bInterview = await screenFor(B);
      expect(await createReport(A, bInterview, { model: mockJsonModel(modelReply) })).toBeNull();
      expect(await testDb().$count(feedback)).toBe(0);
      expect(await testDb().$count(rubricScores)).toBe(0);
    });

    it('A cannot flag B’s claims, even with B’s ids', async () => {
      const bInterview = await screenFor(B);
      const saved = await createReport(B, bInterview, { model: mockJsonModel(modelReply) });
      const scoreId = saved!.scores[0].id;
      expect(
        await flagClaim(A, bInterview.id, { rubricScoreId: scoreId, claimIndex: 0 }),
      ).toBeNull();
      // A's own interview id with B's score id doesn't work either.
      const aInterview = await screenFor(A);
      expect(
        await flagClaim(A, aInterview.id, { rubricScoreId: scoreId, claimIndex: 0 }),
      ).toBeNull();
      expect(await testDb().$count(reportFlags)).toBe(0);
    });
  });

  it('keeps the rubric copy in sync with the code', async () => {
    const interview = await screenFor(A);
    await createReport(A, interview, { model: mockJsonModel(modelReply) });
    const [row] = await testDb().select().from(rubrics);
    expect(row.items.map((i) => i.key)).toEqual(RUBRICS.technical_screen.items.map((i) => i.key));
  });
});

describe('rateReport + getRating', () => {
  beforeEach(async () => {
    await makeUser(A);
    await makeUser(B);
  });

  it('saves one rating per interview and replaces it on a second rating', async () => {
    const interview = await makeInterview(A, 'technical_screen');
    expect(await getRating(A, interview.id)).toBeNull();

    await rateReport(A, interview.id, { rating: 2, comment: '  voice lagged  ' });
    expect(await getRating(A, interview.id)).toMatchObject({ rating: 2, comment: 'voice lagged' });

    await rateReport(A, interview.id, { rating: 5, comment: '   ' });
    expect(await testDb().$count(reportRatings)).toBe(1);
    expect(await getRating(A, interview.id)).toMatchObject({ rating: 5, comment: null });
  });

  it('A cannot rate or read the rating of B’s interview', async () => {
    const bInterview = await makeInterview(B, 'technical_screen');
    await rateReport(B, bInterview.id, { rating: 4 });
    expect(await rateReport(A, bInterview.id, { rating: 1 })).toBeNull();
    expect(await getRating(A, bInterview.id)).toBeNull();
    expect((await getRating(B, bInterview.id))?.rating).toBe(4);
  });
});
