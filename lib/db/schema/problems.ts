// problems is the coding problem bank (hybrid search: tag/role filters plus
// pgvector cosine similarity). Every row carries source attribution
// (source, source_url, source_id, license, original) per the problem-bank rule.
// user_problem_history records which problems a user has been shown or tried.

import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import { problemDifficulty } from './enums';
import { users } from './users';

/** Embedding size: text-embedding-3-small truncated to 512 dimensions. */
export const EMBEDDING_DIMENSIONS = 512;

/**
 * One stdin/stdout test. `hidden: false` = visible (shown as an example and
 * run by "Run"); anything else is hidden and never sent to the client.
 * See lib/coding/tests.ts.
 */
export type ProblemTestCase = { input: string; expected_output: string; hidden?: boolean };

export const problems = pgTable(
  'problems',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    difficulty: problemDifficulty('difficulty').notNull(),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    roles: text('roles')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    test_cases: jsonb('test_cases').$type<ProblemTestCase[]>().notNull().default([]),
    // Attribution. source: 'codeforces' | 'leetcode' | 'github' | 'custom'.
    source: text('source'),
    source_url: text('source_url'),
    source_id: text('source_id'),
    license: text('license'),
    original: boolean('original').notNull().default(false),
    solution_code: text('solution_code'),
    language: text('language'),
    embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_problems_tags').using('gin', t.tags),
    index('idx_problems_roles').using('gin', t.roles),
    index('idx_problems_difficulty').on(t.difficulty),
    index('idx_problems_embedding').using('hnsw', t.embedding.op('vector_cosine_ops')),
  ],
);

export const userProblemHistory = pgTable(
  'user_problem_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    problem_id: uuid('problem_id')
      .notNull()
      .references(() => problems.id, { onDelete: 'cascade' }),
    attempted_at: timestamp('attempted_at', { withTimezone: true }).notNull().defaultNow(),
    completed: boolean('completed').notNull().default(false),
    score: integer('score'),
  },
  (t) => [
    unique('user_problem_history_user_id_problem_id_key').on(t.user_id, t.problem_id),
    index('idx_uph_user').on(t.user_id),
    index('idx_uph_problem').on(t.problem_id),
    check(
      'user_problem_history_score_check',
      sql`${t.score} is null or ${t.score} between 0 and 100`,
    ),
  ],
);

export type Problem = typeof problems.$inferSelect;
export type NewProblem = typeof problems.$inferInsert;
export type UserProblemHistory = typeof userProblemHistory.$inferSelect;
