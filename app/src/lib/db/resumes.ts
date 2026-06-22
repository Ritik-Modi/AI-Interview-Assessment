// =====================================================================
// db/resumes.ts — data access for the `resumes` table.
//
// Manages resume metadata in Supabase. The actual PDF lives in R2;
// this table stores the object key, parsed text, LLM summary, and skills.
// =====================================================================

import 'server-only';
import { supabaseAdmin } from '@/app/src/lib/supabase/admin';
import type { ResumesInsert, ResumesRow, ResumesUpdate } from '@/app/src/lib/supabase/types';

/** Insert a new resume record (typically after upload + parse). */
export async function createResume(input: ResumesInsert): Promise<ResumesRow> {
  const { data, error } = await supabaseAdmin()
    .from('resumes')
    .insert(input)
    .select('*')
    .single();

  if (error) throw new Error(`createResume failed: ${error.message}`);
  return data;
}

/** Fetch a single resume by id. Returns null if not found. */
export async function getResume(id: string): Promise<ResumesRow | null> {
  const { data, error } = await supabaseAdmin()
    .from('resumes')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error(`getResume(${id}) failed: ${error.message}`);
  return data;
}

/** Get all resumes for a user, newest first. */
export async function getResumesByUser(userId: string): Promise<ResumesRow[]> {
  const { data, error } = await supabaseAdmin()
    .from('resumes')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(`getResumesByUser(${userId}) failed: ${error.message}`);
  return data ?? [];
}

/** Get the most recent resume for a user (used when starting interviews). */
export async function getLatestResume(userId: string): Promise<ResumesRow | null> {
  const { data, error } = await supabaseAdmin()
    .from('resumes')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(`getLatestResume(${userId}) failed: ${error.message}`);
  return data;
}

/** Update a resume row (e.g. after parsing completes). */
export async function updateResume(id: string, patch: ResumesUpdate): Promise<ResumesRow> {
  const { data, error } = await supabaseAdmin()
    .from('resumes')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw new Error(`updateResume(${id}) failed: ${error.message}`);
  return data;
}

/** Delete a resume row. Caller should also delete the R2 object. */
export async function deleteResume(id: string): Promise<void> {
  const { error } = await supabaseAdmin().from('resumes').delete().eq('id', id);
  if (error) throw new Error(`deleteResume(${id}) failed: ${error.message}`);
}
