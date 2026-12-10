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

// ─── resumes ────────────────────────────────────────────────────────────
export type ResumesRow = {
  id: string;          // uuid
  user_id: string;     // Clerk user id
  r2_key: string;      // object key in Cloudflare R2
  file_name: string | null;
  parsed_text: string | null;
  summary: string | null;    // ~500-token LLM summary for system prompt
  skills: string[] | null;
  created_at: string;
};

export type ResumesInsert = {
  id?: string;
  user_id: string;
  r2_key: string;
  file_name?: string | null;
  parsed_text?: string | null;
  summary?: string | null;
  skills?: string[] | null;
  created_at?: string;
};

export type ResumesUpdate = Partial<Omit<ResumesInsert, 'id' | 'user_id'>>;

// ─── problems ───────────────────────────────────────────────────────────
export type ProblemsRow = {
  id: string;          // uuid
  title: string;
  description: string;
  difficulty: ProblemDifficulty;
  tags: string[];
  roles: string[];
  test_cases: { input: string; expected_output: string }[];
  source: string | null;
  external_id: string | null;
  url: string | null;
  created_at: string;
};

export type ProblemsInsert = {
  id?: string;
  title: string;
  description: string;
  difficulty: ProblemDifficulty;
  tags?: string[];
  roles?: string[];
  test_cases?: { input: string; expected_output: string }[];
  source?: string | null;
  external_id?: string | null;
  url?: string | null;
  /** pgvector(512), sent as a JSON array string. Not selected in Row. */
  embedding?: string | null;
  created_at?: string;
};

export type ProblemsUpdate = Partial<Omit<ProblemsInsert, 'id'>>;

// ─── user_problem_history ──────────────────────────────────────────────
export type UserProblemHistoryRow = {
  id: string;
  user_id: string;
  problem_id: string;
  attempted_at: string;
  completed: boolean;
  score: number | null;
};

export type UserProblemHistoryInsert = {
  id?: string;
  user_id: string;
  problem_id: string;
  attempted_at?: string;
  completed?: boolean;
  score?: number | null;
};

export type UserProblemHistoryUpdate = Partial<Omit<UserProblemHistoryInsert, 'id'>>;

// ─── interviews ────────────────────────────────────────────────────────
export type InterviewsRow = {
  id: string;
  user_id: string;
  type: InterviewType;
  role: string;
  problem_id: string | null;
  resume_id: string | null;
  status: InterviewStatus;
  score: number | null;
  started_at: string;
  ended_at: string | null;
  created_at: string;
};

export type InterviewsInsert = {
  id?: string;
  user_id: string;
  type: InterviewType;
  role: string;
  problem_id?: string | null;
  resume_id?: string | null;
  status?: InterviewStatus;
  score?: number | null;
  started_at?: string;
  ended_at?: string | null;
  created_at?: string;
};

export type InterviewsUpdate = Partial<Omit<InterviewsInsert, 'id' | 'user_id'>>;

// ─── transcripts ───────────────────────────────────────────────────────
export type TranscriptsRow = {
  id: string;
  interview_id: string;
  turn_index: number;
  speaker: SpeakerRole;
  text: string;
  created_at: string;
};

export type TranscriptsInsert = {
  id?: string;
  interview_id: string;
  turn_index: number;
  speaker: SpeakerRole;
  text: string;
  created_at?: string;
};

export type TranscriptsUpdate = Partial<Omit<TranscriptsInsert, 'id'>>;

// ─── code_submissions ─────────────────────────────────────────────────
export type CodeSubmissionsRow = {
  id: string;
  interview_id: string;
  problem_id: string | null;
  language: string;
  code: string;
  stdout: string | null;
  stderr: string | null;
  passed: boolean | null;
  tests_passed: number | null;
  tests_total: number | null;
  eval_summary: string | null;
  created_at: string;
};

export type CodeSubmissionsInsert = {
  id?: string;
  interview_id: string;
  problem_id?: string | null;
  language: string;
  code: string;
  stdout?: string | null;
  stderr?: string | null;
  passed?: boolean | null;
  tests_passed?: number | null;
  tests_total?: number | null;
  eval_summary?: string | null;
  created_at?: string;
};

export type CodeSubmissionsUpdate = Partial<Omit<CodeSubmissionsInsert, 'id'>>;

// ─── feedback ─────────────────────────────────────────────────────
export type FeedbackRow = {
  id: string;
  interview_id: string;
  score: number | null;
  summary: string | null;
  strengths: string[] | null;
  weaknesses: string[] | null;
  weak_tags: string[];
  suggestions: string[] | null;
  model: string | null;
  created_at: string;
};

export type FeedbackInsert = {
  id?: string;
  interview_id: string;
  score?: number | null;
  summary?: string | null;
  strengths?: string[] | null;
  weaknesses?: string[] | null;
  weak_tags?: string[];
  suggestions?: string[] | null;
  model?: string | null;
  created_at?: string;
};

export type FeedbackUpdate = Partial<Omit<FeedbackInsert, 'id' | 'interview_id'>>;

// ─── match_problems() RPC ─────────────────────────────────────────
export type MatchProblemsRow = {
  id: string;
  title: string;
  description: string;
  difficulty: ProblemDifficulty;
  tags: string[];
  roles: string[];
  test_cases: { input: string; expected_output: string }[];
  similarity: number;
};

export type Database = {
  public: {
    Tables: {
      users: {
        Row: UsersRow;
        Insert: UsersInsert;
        Update: UsersUpdate;
        Relationships: [];
      };
      resumes: {
        Row: ResumesRow;
        Insert: ResumesInsert;
        Update: ResumesUpdate;
        Relationships: [];
      };
      problems: {
        Row: ProblemsRow;
        Insert: ProblemsInsert;
        Update: ProblemsUpdate;
        Relationships: [];
      };
      user_problem_history: {
        Row: UserProblemHistoryRow;
        Insert: UserProblemHistoryInsert;
        Update: UserProblemHistoryUpdate;
        Relationships: [];
      };
      interviews: {
        Row: InterviewsRow;
        Insert: InterviewsInsert;
        Update: InterviewsUpdate;
        Relationships: [];
      };
      transcripts: {
        Row: TranscriptsRow;
        Insert: TranscriptsInsert;
        Update: TranscriptsUpdate;
        Relationships: [];
      };
      code_submissions: {
        Row: CodeSubmissionsRow;
        Insert: CodeSubmissionsInsert;
        Update: CodeSubmissionsUpdate;
        Relationships: [];
      };
      feedback: {
        Row: FeedbackRow;
        Insert: FeedbackInsert;
        Update: FeedbackUpdate;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      match_problems: {
        Args: {
          query_embedding: string;
          match_role?: string | null;
          match_difficulty?: ProblemDifficulty | null;
          filter_tags?: string[] | null;
          exclude_ids?: string[];
          match_count?: number;
        };
        Returns: MatchProblemsRow[];
      };
    };
    Enums: {
      interview_type: InterviewType;
      interview_status: InterviewStatus;
      problem_difficulty: ProblemDifficulty;
      speaker_role: SpeakerRole;
    };
    CompositeTypes: { [_ in never]: never };
  };
}
