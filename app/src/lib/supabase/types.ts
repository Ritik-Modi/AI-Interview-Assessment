// =====================================================================
// types.ts — hand-written Database types mirroring supabase/schema.sql (v3.0).
//
// Keep this in sync with supabase/schema.sql. When the schema stabilises
// you can replace this with generated types:
//   supabase gen types typescript --project-id <id> > app/src/lib/supabase/types.ts
//
// For now we type the tables we actually touch in the data layer. `Row`,
// `Insert`, and `Update` shapes follow the supabase-js convention.
// =====================================================================

export type InterviewType = 'technical_screen' | 'coding';
export type InterviewStatus = 'in_progress' | 'completed' | 'abandoned';
export type ProblemDifficulty = 'easy' | 'medium' | 'hard';
export type SpeakerRole = 'ai' | 'user' | 'system';

// NOTE: use `type` (not `interface`) for table shapes. supabase-js constrains
// rows to `Record<string, unknown>`, which object `type` aliases satisfy via an
// implicit index signature but `interface` declarations do not.
export type UsersRow = {
  id: string; // Clerk user id, e.g. 'user_2abc...'
  email: string;
  full_name: string | null;
  target_role: string | null;
  created_at: string;
  updated_at: string;
};

export type UsersInsert = {
  id: string;
  email: string;
  full_name?: string | null;
  target_role?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type UsersUpdate = Partial<Omit<UsersInsert, 'id'>>;

export type Database = {
  public: {
    Tables: {
      users: {
        Row: UsersRow;
        Insert: UsersInsert;
        Update: UsersUpdate;
        Relationships: [];
      };
      // Other tables (resumes, problems, interviews, transcripts,
      // code_submissions, feedback) will be added as those layers land.
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: {
      interview_type: InterviewType;
      interview_status: InterviewStatus;
      problem_difficulty: ProblemDifficulty;
      speaker_role: SpeakerRole;
    };
    CompositeTypes: { [_ in never]: never };
  };
}
