// Resume metadata. The PDF itself lives in R2 under r2_key. Every function
// takes the owner's userId and only touches that user's rows.

import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '../client';
import { resumes, type NewResume, type Resume } from '../schema';
import { isUuid } from './ids';

export type ResumePatch = Partial<
  Pick<NewResume, 'file_name' | 'parsed_text' | 'summary' | 'skills' | 'r2_key'>
>;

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

export async function updateResume(
  userId: string,
  id: string,
  patch: ResumePatch,
): Promise<Resume | null> {
  if (!isUuid(id)) return null;
  const [row] = await getDb()
    .update(resumes)
    .set(patch)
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
