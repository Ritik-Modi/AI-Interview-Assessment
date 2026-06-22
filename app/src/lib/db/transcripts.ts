import 'server-only';
import { supabaseAdmin } from '@/app/src/lib/supabase/admin';
import type {
  TranscriptsRow,
  TranscriptsInsert,
} from '@/app/src/lib/supabase/types';

export async function insertTranscriptTurn(
  input: TranscriptsInsert,
): Promise<TranscriptsRow> {
  const { data, error } = await supabaseAdmin()
    .from('transcripts')
    .insert(input)
    .select('*')
    .single();

  if (error)
    throw new Error(`insertTranscriptTurn failed: ${error.message}`);
  return data;
}

export async function getTranscript(
  interviewId: string,
): Promise<TranscriptsRow[]> {
  const { data, error } = await supabaseAdmin()
    .from('transcripts')
    .select('*')
    .eq('interview_id', interviewId)
    .order('turn_index', { ascending: true });

  if (error)
    throw new Error(
      `getTranscript(${interviewId}) failed: ${error.message}`,
    );
  return data;
}
