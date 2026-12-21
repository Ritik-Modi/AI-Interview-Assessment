// Rubric reports (T8). `rubrics` holds a copy of each rubric version from
// lib/report/rubrics.ts; `rubric_scores` holds one row per interview and
// rubric item, with the claims that survived quote checks; `report_flags`
// records claims a user says are wrong (they feed the calibration set);
// `report_ratings` holds the candidate's 1–5 rating of the session.
// Like the other child tables, scores and flags are owned through
// interview_id, so repo functions join interviews to check ownership.

import { sql } from 'drizzle-orm';
import {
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
import { interviewType } from './enums';
import { interviews } from './interviews';

/** A claim as stored: only claims whose quotes passed verification. */
export type StoredClaim = {
  kind: 'strength' | 'weakness';
  text: string;
  /** ref is "T<turn_index>" or "S<n>"; quote is '' for judge facts. */
  evidence: { ref: string; quote: string }[];
};

/** Rubric item as copied from lib/report/rubrics.ts. */
export type StoredRubricItem = {
  key: string;
  label: string;
  description: string;
  weight: number;
  scoredBy: 'model' | 'judge';
  anchors: Record<'1' | '2' | '3' | '4', string>;
};

export const rubrics = pgTable('rubrics', {
  /** e.g. "technical_screen.v1". */
  id: text('id').primaryKey(),
  interview_type: interviewType('interview_type').notNull(),
  version: integer('version').notNull(),
  title: text('title').notNull(),
  items: jsonb('items').$type<StoredRubricItem[]>().notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const rubricScores = pgTable(
  'rubric_scores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    interview_id: uuid('interview_id')
      .notNull()
      .references(() => interviews.id, { onDelete: 'cascade' }),
    rubric_id: text('rubric_id')
      .notNull()
      .references(() => rubrics.id),
    item_key: text('item_key').notNull(),
    /** 1–4, or null for "insufficient evidence". */
    score: integer('score'),
    scored_by: text('scored_by').$type<'model' | 'judge'>().notNull(),
    claims: jsonb('claims').$type<StoredClaim[]>().notNull().default([]),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('rubric_scores_interview_item_key').on(t.interview_id, t.item_key),
    index('idx_rubric_scores_interview').on(t.interview_id),
    check('rubric_scores_score_check', sql`${t.score} between 1 and 4`),
  ],
);

export const reportFlags = pgTable(
  'report_flags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    interview_id: uuid('interview_id')
      .notNull()
      .references(() => interviews.id, { onDelete: 'cascade' }),
    rubric_score_id: uuid('rubric_score_id')
      .notNull()
      .references(() => rubricScores.id, { onDelete: 'cascade' }),
    claim_index: integer('claim_index').notNull(),
    /** Copy of the claim text at flag time, so the calibration set survives re-grades. */
    claim_text: text('claim_text').notNull(),
    reason: text('reason'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('report_flags_score_claim_key').on(t.rubric_score_id, t.claim_index),
    index('idx_report_flags_interview').on(t.interview_id),
  ],
);

export type RubricRow = typeof rubrics.$inferSelect;
export type RubricScore = typeof rubricScores.$inferSelect;
export type NewRubricScore = typeof rubricScores.$inferInsert;
export type ReportFlag = typeof reportFlags.$inferSelect;

// How the candidate rated the whole session on the report page (1–5 and an
// optional comment). One row per interview; rating again overwrites it.
// Feeds tester feedback; it never changes the score.
export const reportRatings = pgTable(
  'report_ratings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    interview_id: uuid('interview_id')
      .notNull()
      .unique()
      .references(() => interviews.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(),
    comment: text('comment'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('report_ratings_rating_check', sql`${t.rating} between 1 and 5`)],
);

export type ReportRating = typeof reportRatings.$inferSelect;
