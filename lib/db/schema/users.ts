// users mirrors Clerk identities (TEXT ids such as 'user_2abc...'), synced by
// the Clerk webhook and ensureUser(). resumes hold the parsed upload; the PDF
// itself lives in R2 under `r2_key`.
//
// Column keys are snake_case on purpose: rows go straight into API responses,
// and the UI reads these names.

import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { ProjectCard } from '../../interview/context-pack';
import { resumeStatus } from './enums';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  full_name: text('full_name'),
  target_role: text('target_role'),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // Kept current on UPDATE by the trg_users_updated trigger (see drizzle/0002).
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const resumes = pgTable(
  'resumes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    r2_key: text('r2_key').notNull(),
    file_name: text('file_name'),
    parsed_text: text('parsed_text'),
    summary: text('summary'),
    skills: text('skills').array(),
    // 3–5 project cards for the interviewer's context pack (lib/interview).
    // null = not extracted yet (resumes parsed before T7).
    projects: jsonb('projects').$type<ProjectCard[]>(),
    // Analysis runs in the background after upload (see processResume).
    // 'processing' → 'ready' or 'failed'. `error` is a user-facing message.
    status: resumeStatus('status').notNull().default('processing'),
    error: text('error'),
    // Set whenever status changes, so a run that died mid-way can be spotted.
    status_updated_at: timestamp('status_updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_resumes_user').on(t.user_id)],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Resume = typeof resumes.$inferSelect;
export type NewResume = typeof resumes.$inferInsert;
