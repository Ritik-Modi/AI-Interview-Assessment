// "User A cannot read or write user B's data" for every user-owned table.
// Child rows (transcripts, code submissions, feedback) are owned through
// their interview, so these also cover the execute route's ownership check:
// it calls getInterview(userId, id) and insertCodeSubmission(userId, ...).

import { beforeEach, describe, expect, it } from 'vitest';
import { codeSubmissions, feedback, resumes, transcripts } from '@/lib/db/schema';
import { makeInterview, makeProblem, makeResume, makeUser } from '@/test/integration/fixtures';
import { testDb } from '@/test/integration/test-db';
import {
  getFeedback,
  getInterview,
  getRecentWeakTags,
  getTranscript,
  insertCodeSubmission,
  insertFeedback,
  insertTranscriptTurn,
  listCodeSubmissions,
  listInterviews,
  updateInterview,
} from './interviews';
import { getSeenProblemIds, recordProblemsShown } from './problems';
import { deleteResume, getLatestResume, getResume, listResumes, updateResume } from './resumes';

const A = 'user_a';
const B = 'user_b';

let bInterviewId: string;
let bResumeId: string;

beforeEach(async () => {
  await makeUser(A);
  await makeUser(B);
  const interview = await makeInterview(B);
  bInterviewId = interview.id;
  bResumeId = (await makeResume(B)).id;
  await insertTranscriptTurn(B, {
    interview_id: bInterviewId,
    turn_index: 0,
    speaker: 'user',
    text: 'B private answer',
  });
  await insertCodeSubmission(B, { interview_id: bInterviewId, language: 'python', code: 'B code' });
  await insertFeedback(B, { interview_id: bInterviewId, score: 55, weak_tags: ['b-weak-tag'] });
});

describe('interviews', () => {
  it('A cannot read B', async () => {
    expect(await getInterview(A, bInterviewId)).toBeNull();
    expect(await listInterviews(A)).toEqual([]);
    expect(await getInterview(B, bInterviewId)).not.toBeNull();
  });

  it('A cannot update B', async () => {
    expect(await updateInterview(A, bInterviewId, { status: 'abandoned', score: 0 })).toBeNull();
    expect((await getInterview(B, bInterviewId))?.status).toBe('in_progress');
  });
});

describe('transcripts', () => {
  it('A cannot read B', async () => {
    expect(await getTranscript(A, bInterviewId)).toEqual([]);
    expect(await getTranscript(B, bInterviewId)).toHaveLength(1);
  });

  it('A cannot write into B', async () => {
    const turn = await insertTranscriptTurn(A, {
      interview_id: bInterviewId,
      turn_index: 1,
      speaker: 'user',
      text: 'injected',
    });
    expect(turn).toBeNull();
    expect(await testDb().$count(transcripts)).toBe(1);
  });
});

describe('resumes', () => {
  it('A cannot read B', async () => {
    expect(await getResume(A, bResumeId)).toBeNull();
    expect(await listResumes(A)).toEqual([]);
    expect(await getLatestResume(A)).toBeNull();
  });

  it('A cannot update or delete B', async () => {
    expect(await updateResume(A, bResumeId, { summary: 'overwritten' })).toBeNull();
    expect(await deleteResume(A, bResumeId)).toBeNull();
    const still = await getResume(B, bResumeId);
    expect(still?.summary).toBe(`Summary for ${B}`);
    expect(await testDb().$count(resumes)).toBe(1);
  });
});

describe('code submissions (execute route)', () => {
  it('A cannot read B', async () => {
    expect(await listCodeSubmissions(A, bInterviewId)).toEqual([]);
    expect(await listCodeSubmissions(B, bInterviewId)).toHaveLength(1);
  });

  it('A cannot record a run against B', async () => {
    const problem = await makeProblem();
    const row = await insertCodeSubmission(A, {
      interview_id: bInterviewId,
      problem_id: problem.id,
      language: 'python',
      code: 'print("A")',
    });
    expect(row).toBeNull();
    expect(await testDb().$count(codeSubmissions)).toBe(1);
  });
});

describe('feedback', () => {
  it('A cannot read B', async () => {
    expect(await getFeedback(A, bInterviewId)).toBeNull();
    expect(await getRecentWeakTags(A)).toEqual([]);
    expect(await getRecentWeakTags(B)).toEqual(['b-weak-tag']);
  });

  it('A cannot write B', async () => {
    const aInterview = await makeInterview(A);
    expect(await insertFeedback(A, { interview_id: bInterviewId, score: 100 })).toBeNull();
    expect(await insertFeedback(A, { interview_id: aInterview.id, score: 90 })).not.toBeNull();
    expect((await getFeedback(B, bInterviewId))?.score).toBe(55);
    expect(await testDb().$count(feedback)).toBe(2);
  });
});

describe('problem history', () => {
  it("A does not see B's seen problems", async () => {
    const problem = await makeProblem();
    await recordProblemsShown(B, [problem.id]);
    expect(await getSeenProblemIds(A)).toEqual([]);
    expect(await getSeenProblemIds(B)).toEqual([problem.id]);
  });
});
