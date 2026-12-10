// Small builders for integration tests. They go through the repo layer so
// the tests exercise the same code the routes use.

import { createInterview } from '@/lib/db/repo/interviews';
import { createResume } from '@/lib/db/repo/resumes';
import { upsertUser } from '@/lib/db/repo/users';
import { EMBEDDING_DIMENSIONS, problems, type NewProblem } from '@/lib/db/schema';
import { testDb } from './test-db';

export async function makeUser(id: string) {
  return upsertUser({ id, email: `${id}@example.test`, full_name: `User ${id}` });
}

export async function makeInterview(
  userId: string,
  type: 'coding' | 'technical_screen' = 'coding',
) {
  return createInterview({ user_id: userId, type, role: 'swe' });
}

export async function makeResume(userId: string, name = 'cv.pdf') {
  return createResume({
    user_id: userId,
    r2_key: `resumes/${userId}/${name}`,
    file_name: name,
    summary: `Summary for ${userId}`,
    skills: ['typescript'],
  });
}

/** Problems are inserted directly: the repo has no write path for the bank. */
export async function makeProblem(overrides: Partial<NewProblem> = {}) {
  const [row] = await testDb()
    .insert(problems)
    .values({
      title: 'Problem',
      description: 'Read n, print n.',
      difficulty: 'easy',
      tags: ['arrays'],
      roles: ['swe'],
      test_cases: [{ input: '1\n', expected_output: '1' }],
      source: 'custom',
      original: true,
      ...overrides,
    })
    .returning();
  return row;
}

/** A 512-dim vector with weights on the first few axes, e.g. axis([1, 0.5]). */
export function axis(weights: number[]): number[] {
  const v = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  weights.forEach((w, i) => (v[i] = w));
  return v;
}
