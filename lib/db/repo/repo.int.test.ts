import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { feedback as feedbackTable, problems, resumes, users } from '@/lib/db/schema';
import {
  axis,
  makeInterview,
  makeProblem,
  makeResume,
  makeUser,
} from '@/test/integration/fixtures';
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
import {
  countProblems,
  getProblem,
  getProblemForGrading,
  getSeenProblemIds,
  latestProblemCreatedAt,
  listProblems,
  matchProblems,
  recordProblemAttempt,
  recordProblemsShown,
} from './problems';
import { getLatestResume, listResumes } from './resumes';
import { deleteUser, getUser, updateUser, upsertUser } from './users';

describe('users', () => {
  it('upserts by Clerk id and keeps fields that were not passed', async () => {
    await upsertUser({ id: 'user_1', email: 'a@example.test', full_name: 'A', target_role: 'swe' });
    const again = await upsertUser({ id: 'user_1', email: 'b@example.test' });
    expect(again.email).toBe('b@example.test');
    expect(again.full_name).toBe('A');
    expect(again.target_role).toBe('swe');
    expect(await testDb().$count(users)).toBe(1);
  });

  it('bumps updated_at on update through the trigger', async () => {
    const created = await makeUser('user_1');
    await new Promise((r) => setTimeout(r, 20));
    const updated = await updateUser('user_1', { target_role: 'frontend' });
    expect(updated?.target_role).toBe('frontend');
    expect(updated!.updated_at.getTime()).toBeGreaterThan(created.updated_at.getTime());
  });

  it('cascades a user delete to everything they own', async () => {
    await makeUser('user_1');
    const resume = await makeResume('user_1');
    const interview = await makeInterview('user_1');
    await insertTranscriptTurn('user_1', {
      interview_id: interview.id,
      turn_index: 0,
      speaker: 'ai',
      text: 'Hi',
    });
    await deleteUser('user_1');
    expect(await getUser('user_1')).toBeNull();
    expect(await testDb().select().from(resumes).where(eq(resumes.id, resume.id))).toHaveLength(0);
    expect(await getInterview('user_1', interview.id)).toBeNull();
  });
});

describe('interviews and children', () => {
  it('lists newest first and updates status', async () => {
    await makeUser('user_1');
    const first = await makeInterview('user_1');
    const second = await makeInterview('user_1', 'technical_screen');
    expect((await listInterviews('user_1')).map((i) => i.id)).toEqual([second.id, first.id]);

    const ended = new Date();
    const updated = await updateInterview('user_1', first.id, {
      status: 'completed',
      score: 80,
      ended_at: ended,
    });
    expect(updated).toMatchObject({ status: 'completed', score: 80 });
    expect(updated!.ended_at!.getTime()).toBe(ended.getTime());
  });

  it('rejects a score outside 0..100', async () => {
    await makeUser('user_1');
    const interview = await makeInterview('user_1');
    await expect(updateInterview('user_1', interview.id, { score: 101 })).rejects.toThrow();
  });

  it('returns null for ids that are not UUIDs instead of throwing', async () => {
    await makeUser('user_1');
    expect(await getInterview('user_1', 'not-a-uuid')).toBeNull();
    expect(await getTranscript('user_1', 'cf-123A')).toEqual([]);
    expect(await getProblem('cf-123A')).toBeNull();
  });

  it('orders transcript turns and rejects a duplicate turn index', async () => {
    await makeUser('user_1');
    const interview = await makeInterview('user_1');
    const turn = (turn_index: number, text: string) =>
      insertTranscriptTurn('user_1', {
        interview_id: interview.id,
        turn_index,
        speaker: 'user',
        text,
      });
    await turn(1, 'second');
    await turn(0, 'first');
    expect((await getTranscript('user_1', interview.id)).map((t) => t.text)).toEqual([
      'first',
      'second',
    ]);
    await expect(turn(1, 'again')).rejects.toThrow();
  });

  it('stores code submissions and one feedback row per interview', async () => {
    await makeUser('user_1');
    const interview = await makeInterview('user_1');
    const problem = await makeProblem();
    const sub = await insertCodeSubmission('user_1', {
      interview_id: interview.id,
      problem_id: problem.id,
      language: 'python',
      code: 'print(1)',
      passed: true,
      tests_passed: 1,
      tests_total: 1,
    });
    expect(sub?.passed).toBe(true);
    expect(await listCodeSubmissions('user_1', interview.id)).toHaveLength(1);

    await insertFeedback('user_1', { interview_id: interview.id, score: 70, weak_tags: ['dp'] });
    expect((await getFeedback('user_1', interview.id))?.score).toBe(70);
    await expect(
      insertFeedback('user_1', { interview_id: interview.id, score: 71 }),
    ).rejects.toThrow();
  });

  it('collects distinct weak tags from recent reports', async () => {
    await makeUser('user_1');
    for (const tags of [['dp', 'graphs'], ['dp'], ['strings']]) {
      const interview = await makeInterview('user_1');
      await insertFeedback('user_1', { interview_id: interview.id, weak_tags: tags });
    }
    expect((await getRecentWeakTags('user_1')).sort()).toEqual(['dp', 'graphs', 'strings']);
    expect(await testDb().$count(feedbackTable)).toBe(3);
  });
});

describe('resumes', () => {
  it('lists newest first and returns the latest', async () => {
    await makeUser('user_1');
    await makeResume('user_1', 'old.pdf');
    await new Promise((r) => setTimeout(r, 5));
    const newest = await makeResume('user_1', 'new.pdf');
    expect((await listResumes('user_1'))[0].id).toBe(newest.id);
    expect((await getLatestResume('user_1'))?.id).toBe(newest.id);
    expect(await getLatestResume('user_nobody')).toBeNull();
  });
});

describe('problems', () => {
  it('filters by source, difficulty and any-of tags', async () => {
    await makeProblem({ title: 'A', tags: ['arrays', 'dp'], source: 'github' });
    await makeProblem({ title: 'B', tags: ['graphs'], difficulty: 'hard', source: 'github' });
    await makeProblem({ title: 'C', tags: ['dp'], source: 'codeforces' });

    const titles = async (f: Parameters<typeof listProblems>[0]) =>
      (await listProblems(f)).map((p) => p.title).sort();
    expect(await titles({ source: 'github' })).toEqual(['A', 'B']);
    expect(await titles({ tags: ['dp', 'nothing'] })).toEqual(['A', 'C']);
    expect(await titles({ difficulty: 'hard' })).toEqual(['B']);
    expect(await countProblems('github')).toBe(2);
    expect(await latestProblemCreatedAt('codeforces')).toBeInstanceOf(Date);
    expect(await latestProblemCreatedAt('leetcode')).toBeNull();
  });

  it('returns stored test cases and attribution, without the embedding', async () => {
    const p = await makeProblem({
      source: 'github',
      source_url: 'https://github.com/x/y',
      source_id: 'icc/arrays/one',
      license: 'Apache-2.0',
      original: false,
      embedding: axis([1]),
    });
    expect(await getProblemForGrading(p.id)).toEqual({
      id: p.id,
      title: p.title,
      description: p.description,
      difficulty: 'easy',
      tags: ['arrays'],
      test_cases: [{ input: '1\n', expected_output: '1' }],
    });
    const summary = await getProblem(p.id);
    expect(summary).toMatchObject({ license: 'Apache-2.0', source_id: 'icc/arrays/one' });
    expect(summary).not.toHaveProperty('embedding');
    expect(await getProblemForGrading('00000000-0000-4000-8000-000000000000')).toBeNull();
    expect(await getProblemForGrading('cf-123A')).toBeNull();
  });

  it('matches by cosine similarity with filters and exclusions', async () => {
    const near = await makeProblem({ title: 'near', embedding: axis([1, 0.1]) });
    const mid = await makeProblem({ title: 'mid', embedding: axis([1, 1]) });
    await makeProblem({ title: 'far', embedding: axis([0, 0, 1]) });
    await makeProblem({ title: 'frontend', roles: ['frontend'], embedding: axis([1]) });
    await makeProblem({ title: 'no-embedding' });

    const query = axis([1]);
    const top = await matchProblems({ embedding: query, role: 'swe', count: 3 });
    expect(top.map((p) => p.title)).toEqual(['near', 'mid', 'far']);
    expect(top[0].similarity).toBeGreaterThan(top[1].similarity);

    const skipped = await matchProblems({
      embedding: query,
      role: 'swe',
      excludeIds: [near.id, 'not-a-uuid'],
      count: 1,
    });
    expect(skipped[0].id).toBe(mid.id);
  });

  it('records history once per problem and upserts attempts', async () => {
    await makeUser('user_1');
    const a = await makeProblem();
    const b = await makeProblem();
    await recordProblemsShown('user_1', [a.id, b.id, a.id]);
    await recordProblemsShown('user_1', [a.id]);
    expect((await getSeenProblemIds('user_1')).sort()).toEqual([a.id, b.id].sort());

    await recordProblemAttempt('user_1', a.id, 90);
    await recordProblemAttempt('user_1', 'not-a-uuid', 50);
    expect(await getSeenProblemIds('user_1')).toHaveLength(2);
  });

  it('deleting a problem nulls interview links but keeps the interview', async () => {
    await makeUser('user_1');
    const problem = await makeProblem();
    const interview = await makeInterview('user_1');
    await insertCodeSubmission('user_1', {
      interview_id: interview.id,
      problem_id: problem.id,
      language: 'python',
      code: 'x',
    });
    await testDb().delete(problems).where(eq(problems.id, problem.id));
    const [sub] = await listCodeSubmissions('user_1', interview.id);
    expect(sub.problem_id).toBeNull();
  });
});
