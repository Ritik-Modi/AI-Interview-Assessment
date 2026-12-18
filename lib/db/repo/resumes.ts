// Resume metadata. The PDF itself lives in R2 under r2_key. Every function
// takes the owner's userId and only touches that user's rows.

import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '../client';
import { resumes, type NewResume, type Resume } from '../schema';
import { isUuid } from './ids';

export type ResumePatch = Partial<
  Pick<
    NewResume,
    'file_name' | 'parsed_text' | 'summary' | 'skills' | 'projects' | 'r2_key' | 'status' | 'error'
  >
>;

/** A run still 'processing' after this long has died (timeout or crash). */
export const RESUME_PROCESSING_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Treats a 'processing' row whose run outlived the timeout as failed, so the
 * UI stops waiting and offers a retry. Pure; doesn't write to the DB.
 */
export function withStaleCheck(row: Resume, now = Date.now()): Resume {
  if (
    row.status === 'processing' &&
    now - row.status_updated_at.getTime() > RESUME_PROCESSING_TIMEOUT_MS
  ) {
    return { ...row, status: 'failed', error: 'Analysis took too long. Please retry.' };
  }
  return row;
}

export async function createResume(input: NewResume): Promise<Resume> {
  const [row] = await getDb().insert(resumes).values(input).returning();
  return row;
}

/** The resume if it exists and belongs to userId, else null. */
export async function getResume(userId: string, id: string): Promise<Resume | null> {
  if (!isUuid(id)) return null;
  const [row] = await getDb()
    .select()
    .from(resumes)
    .where(and(eq(resumes.id, id), eq(resumes.user_id, userId)))
    .limit(1);
  return row ?? null;
}

/** All of the user's resumes, newest first. */
export async function listResumes(userId: string): Promise<Resume[]> {
  return getDb()
    .select()
    .from(resumes)
    .where(eq(resumes.user_id, userId))
    .orderBy(desc(resumes.created_at));
}

export async function getLatestResume(userId: string): Promise<Resume | null> {
  const [row] = await getDb()
    .select()
    .from(resumes)
    .where(eq(resumes.user_id, userId))
    .orderBy(desc(resumes.created_at))
    .limit(1);
  return row ?? null;
}

/** The newest resume whose analysis finished; what interviews and problem picks use. */
export async function getLatestReadyResume(userId: string): Promise<Resume | null> {
  const [row] = await getDb()
    .select()
    .from(resumes)
    .where(and(eq(resumes.user_id, userId), eq(resumes.status, 'ready')))
    .orderBy(desc(resumes.created_at))
    .limit(1);
  return row ?? null;
}

export async function updateResume(
  userId: string,
  id: string,
  patch: ResumePatch,
): Promise<Resume | null> {
  if (!isUuid(id)) return null;
  const [row] = await getDb()
    .update(resumes)
    .set(patch.status ? { ...patch, status_updated_at: new Date() } : patch)
    .where(and(eq(resumes.id, id), eq(resumes.user_id, userId)))
    .returning();
  return row ?? null;
}

/** Deletes the row and returns it (null if not the user's). The caller deletes the R2 object. */
export async function deleteResume(userId: string, id: string): Promise<Resume | null> {
  if (!isUuid(id)) return null;
  const [row] = await getDb()
    .delete(resumes)
    .where(and(eq(resumes.id, id), eq(resumes.user_id, userId)))
    .returning();
  return row ?? null;
}
