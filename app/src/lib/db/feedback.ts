import 'server-only';
import { supabaseAdmin } from '@/app/src/lib/supabase/admin';
import type { FeedbackRow, FeedbackInsert } from '@/app/src/lib/supabase/types';

export async function getFeedback(
  interviewId: string,
): Promise<FeedbackRow | null> {
  const { data, error } = await supabaseAdmin()
    .from('feedback')
    .select('*')
    .eq('interview_id', interviewId)
    .maybeSingle();

  if (error)
    throw new Error(`getFeedback(${interviewId}) failed: ${error.message}`);
  return data;
}

export async function insertFeedback(
  input: FeedbackInsert,
): Promise<FeedbackRow> {
  const { data, error } = await supabaseAdmin()
    .from('feedback')
    .insert(input)
    .select('*')
    .single();

  if (error) throw new Error(`insertFeedback failed: ${error.message}`);
  return data;
}
