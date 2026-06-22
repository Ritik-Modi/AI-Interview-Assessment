import 'server-only';
import { supabaseAdmin } from '@/app/src/lib/supabase/admin';
import type {
  InterviewsRow,
  InterviewsInsert,
  InterviewsUpdate,
} from '@/app/src/lib/supabase/types';

export async function createInterview(
  input: InterviewsInsert,
): Promise<InterviewsRow> {
  const { data, error } = await supabaseAdmin()
    .from('interviews')
    .insert(input)
    .select('*')
    .single();

  if (error) throw new Error(`createInterview failed: ${error.message}`);
  return data;
}

export async function getInterview(id: string): Promise<InterviewsRow | null> {
  const { data, error } = await supabaseAdmin()
    .from('interviews')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error(`getInterview(${id}) failed: ${error.message}`);
  return data;
}

export async function updateInterview(
  id: string,
  patch: InterviewsUpdate,
): Promise<InterviewsRow> {
  const { data, error } = await supabaseAdmin()
    .from('interviews')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw new Error(`updateInterview(${id}) failed: ${error.message}`);
  return data;
}

export async function listInterviewsByUser(
  userId: string,
): Promise<InterviewsRow[]> {
  const { data, error } = await supabaseAdmin()
    .from('interviews')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error)
    throw new Error(`listInterviewsByUser(${userId}) failed: ${error.message}`);
  return data;
}
