// interviews (one per session) and the rows that belong to one: transcripts
// (written turn by turn), code_submissions and feedback (1:1, the report
// header; per-item rubric scores live in reports.ts). Only
// interviews has a user_id; the child tables are owned through interview_id,
// so repo functions join through interviews to check ownership.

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
} from 'drizzle-orm/pg-core';
import type { ContextPack } from '../../interview/context-pack';
import type { RoundState } from '../../interview/round';
import type { RoundSummary } from '../../interview/summary';
import { interviewStatus, interviewType, speakerRole } from './enums';
import { problems } from './problems';
import { resumes, users } from './users';

export const interviews = pgTable(
  'interviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: interviewType('type').notNull(),
    role: text('role').notNull(),
    problem_id: uuid('problem_id').references(() => problems.id, { onDelete: 'set null' }),
    resume_id: uuid('resume_id').references(() => resumes.id, { onDelete: 'set null' }),
    status: interviewStatus('status').notNull().default('in_progress'),
    score: integer('score'),
    started_at: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    ended_at: timestamp('ended_at', { withTimezone: true }),
    // Round engine (lib/interview). The pack is built once before the session;
    // the state changes every turn (saves are conditional on state.seq); the
    // summary (claims, open probes) is updated in the background.
    context_pack: jsonb('context_pack').$type<ContextPack>(),
    round_state: jsonb('round_state').$type<RoundState>(),
    round_summary: jsonb('round_summary').$type<RoundSummary>(),
    // Interviewer voice key (lib/voice/voices.ts), picked before a voice
    // interview starts and kept for reconnects. Null = the default voice.
    voice: text('voice'),
    // The candidate asked for the 3-minute warm-up (T12). Read once, when the
    // context pack (and its round plan) is built.
    warm_up: boolean('warm_up').notNull().default(false),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_interviews_user').on(t.user_id, t.created_at.desc()),
    index('idx_interviews_problem').on(t.problem_id),
    check('interviews_score_check', sql`${t.score} between 0 and 100`),
  ],
);

export const transcripts = pgTable(
  'transcripts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    interview_id: uuid('interview_id')
      .notNull()
      .references(() => interviews.id, { onDelete: 'cascade' }),
    turn_index: integer('turn_index').notNull(),
    speaker: speakerRole('speaker').notNull(),
    text: text('text').notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('transcripts_interview_id_turn_index_key').on(t.interview_id, t.turn_index),
    index('idx_transcripts_interview').on(t.interview_id, t.turn_index),
  ],
);

export const codeSubmissions = pgTable(
  'code_submissions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    interview_id: uuid('interview_id')
      .notNull()
      .references(() => interviews.id, { onDelete: 'cascade' }),
    problem_id: uuid('problem_id').references(() => problems.id, { onDelete: 'set null' }),
    /** 'run' checks visible tests only; 'submit' judges every test. */
    kind: text('kind').$type<'run' | 'submit'>().notNull().default('run'),
    language: text('language').notNull(),
    code: text('code').notNull(),
    stdout: text('stdout'),
    stderr: text('stderr'),
    passed: boolean('passed'),
    tests_passed: integer('tests_passed'),
    tests_total: integer('tests_total'),
    eval_summary: text('eval_summary'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_submissions_interview').on(t.interview_id)],
);

export const feedback = pgTable(
  'feedback',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    interview_id: uuid('interview_id')
      .notNull()
      .unique()
      .references(() => interviews.id, { onDelete: 'cascade' }),
    score: integer('score'),
    summary: text('summary'),
    strengths: text('strengths').array(),
    weaknesses: text('weaknesses').array(),
    weak_tags: text('weak_tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    suggestions: text('suggestions').array(),
    model: text('model'),
    /** Rubric version the report was graded with (T8). Null for v1 reports. */
    rubric_id: text('rubric_id'),
    insufficient_evidence: boolean('insufficient_evidence').notNull().default(false),
    /** The candidate's words or code contained instructions aimed at the grader. */
    injection_suspected: boolean('injection_suspected').notNull().default(false),
    /** Claims the model made, and how many were dropped by quote checks (T9 reads these). */
    claims_total: integer('claims_total'),
    claims_dropped: integer('claims_dropped'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_feedback_interview').on(t.interview_id),
    check('feedback_score_check', sql`${t.score} between 0 and 100`),
  ],
);

export type Interview = typeof interviews.$inferSelect;
export type NewInterview = typeof interviews.$inferInsert;
export type Transcript = typeof transcripts.$inferSelect;
export type NewTranscript = typeof transcripts.$inferInsert;
export type CodeSubmission = typeof codeSubmissions.$inferSelect;
export type NewCodeSubmission = typeof codeSubmissions.$inferInsert;
export type Feedback = typeof feedback.$inferSelect;
export type NewFeedback = typeof feedback.$inferInsert;
