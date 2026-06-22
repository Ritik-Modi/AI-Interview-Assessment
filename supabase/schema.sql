-- =====================================================================
-- AI Interview Platform — Database Schema (Supabase / PostgreSQL)
-- v3.0 · June 2026
--
-- Stack notes:
--   • Auth is handled by Clerk, so user IDs are Clerk's TEXT ids
--     (e.g. 'user_2abc...'), NOT Supabase auth.uid() UUIDs.
--   • pgvector powers Hybrid + Memory RAG over the problem bank.
--   • Embeddings are 512-dim (truncated text-embedding-3-small).
--
-- Apply with:  supabase db push   (or paste into the SQL editor)
-- =====================================================================

-- ---------- Extensions ----------
create extension if not exists "pgcrypto";   -- gen_random_uuid()
create extension if not exists "vector";     -- pgvector

-- ---------- Enums ----------
do $$ begin
  create type interview_type as enum ('technical_screen', 'coding');
exception when duplicate_object then null; end $$;

do $$ begin
  create type interview_status as enum ('in_progress', 'completed', 'abandoned');
exception when duplicate_object then null; end $$;

do $$ begin
  create type problem_difficulty as enum ('easy', 'medium', 'hard');
exception when duplicate_object then null; end $$;

do $$ begin
  create type speaker_role as enum ('ai', 'user', 'system');
exception when duplicate_object then null; end $$;

-- =====================================================================
-- users  — mirror of Clerk identities (synced via Clerk webhook)
-- =====================================================================
create table if not exists users (
  id          text primary key,                 -- Clerk user id
  email       text unique not null,
  full_name   text,
  target_role text,                              -- e.g. 'frontend', 'backend', 'swe'
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- =====================================================================
-- resumes  — uploaded PDFs (stored in R2) + parsed summary for prompts
-- =====================================================================
create table if not exists resumes (
  id            uuid primary key default gen_random_uuid(),
  user_id       text not null references users(id) on delete cascade,
  r2_key        text not null,                   -- object key in Cloudflare R2
  file_name     text,
  parsed_text   text,                            -- raw pdf-parse output
  summary       text,                            -- ~500-token summary for system prompt
  skills        text[],
  created_at    timestamptz not null default now()
);
create index if not exists idx_resumes_user on resumes(user_id);

-- =====================================================================
-- problems  — RAG problem bank (Hybrid search source)
-- =====================================================================
create table if not exists problems (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text not null,
  difficulty  problem_difficulty not null,
  tags        text[] not null default '{}',      -- ['arrays','sliding-window']
  roles       text[] not null default '{}',      -- ['frontend','backend','swe']
  test_cases  jsonb  not null default '[]'::jsonb,-- [{input, expected_output}]
  source        text,                              -- 'codeforces' | 'github' | 'custom'
  solution_code text,                              -- reference solution (GitHub datasets)
  language      text,                              -- primary language (e.g. 'python')
  embedding     vector(512),                       -- truncated text-embedding-3-small
  created_at    timestamptz not null default now()
);

-- GIN indexes for the keyword/array filters in Hybrid RAG
create index if not exists idx_problems_tags  on problems using gin (tags);
create index if not exists idx_problems_roles on problems using gin (roles);
create index if not exists idx_problems_difficulty on problems(difficulty);

-- ANN index for cosine similarity (IVFFlat). Tune `lists` to ~sqrt(rows).
-- Build AFTER seeding so the index has data to cluster on.
create index if not exists idx_problems_embedding
  on problems using ivfflat (embedding vector_cosine_ops) with (lists = 100);

-- =====================================================================
-- interviews  — one row per interview session
-- =====================================================================
create table if not exists interviews (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null references users(id) on delete cascade,
  type        interview_type not null,
  role        text not null,                     -- target role for this session
  problem_id  uuid references problems(id) on delete set null,
  resume_id   uuid references resumes(id) on delete set null,
  status      interview_status not null default 'in_progress',
  score       int check (score between 0 and 100),
  started_at  timestamptz not null default now(),
  ended_at    timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists idx_interviews_user    on interviews(user_id, created_at desc);
create index if not exists idx_interviews_problem on interviews(problem_id);

-- =====================================================================
-- transcripts  — every exchange, written in real-time (resilience)
-- =====================================================================
create table if not exists transcripts (
  id           uuid primary key default gen_random_uuid(),
  interview_id uuid not null references interviews(id) on delete cascade,
  turn_index   int  not null,                    -- ordering + reconnect recovery
  speaker      speaker_role not null,
  text         text not null,
  created_at   timestamptz not null default now(),
  unique (interview_id, turn_index)
);
create index if not exists idx_transcripts_interview
  on transcripts(interview_id, turn_index);

-- =====================================================================
-- code_submissions  — Monaco snapshots + Piston / GPT-4o-mini results
-- =====================================================================
create table if not exists code_submissions (
  id            uuid primary key default gen_random_uuid(),
  interview_id  uuid not null references interviews(id) on delete cascade,
  problem_id    uuid references problems(id) on delete set null,
  language      text not null,
  code          text not null,
  stdout        text,                            -- Piston output
  stderr        text,
  passed        boolean,                         -- all known test cases passed?
  tests_passed  int,
  tests_total   int,
  eval_summary  text,                            -- GPT-4o mini per-submission note
  created_at    timestamptz not null default now()
);
create index if not exists idx_submissions_interview on code_submissions(interview_id);

-- =====================================================================
-- feedback  — Claude Sonnet 4 post-interview report (1:1 with interview)
--             weak_tags feed Memory / Weak-Area RAG
-- =====================================================================
create table if not exists feedback (
  id           uuid primary key default gen_random_uuid(),
  interview_id uuid not null unique references interviews(id) on delete cascade,
  score        int check (score between 0 and 100),
  summary      text,
  strengths    text[],
  weaknesses   text[],
  weak_tags    text[] not null default '{}',     -- e.g. ['dynamic-programming']
  suggestions  text[],
  model        text,                             -- 'claude-sonnet-4' | 'gpt-4o'
  created_at   timestamptz not null default now()
);
create index if not exists idx_feedback_interview on feedback(interview_id);

-- =====================================================================
-- updated_at trigger for users
-- =====================================================================
create or replace function set_updated_at()
returns trigger as $$
begin new.updated_at = now(); return new; end;
$$ language plpgsql;

drop trigger if exists trg_users_updated on users;
create trigger trg_users_updated before update on users
  for each row execute function set_updated_at();

-- =====================================================================
-- RAG retrieval — Hybrid + Memory in one call
--   • cosine similarity on embedding
--   • role / difficulty / tag filters
--   • excludes already-seen problem ids (Memory RAG)
-- =====================================================================
create or replace function match_problems(
  query_embedding vector(512),
  match_role       text    default null,
  match_difficulty problem_difficulty default null,
  filter_tags      text[]  default null,         -- weak tags to bias toward
  exclude_ids      uuid[]  default '{}',          -- problems already seen
  match_count      int     default 1
)
returns table (
  id          uuid,
  title       text,
  description text,
  difficulty  problem_difficulty,
  tags        text[],
  roles       text[],
  test_cases  jsonb,
  similarity  float
)
language sql stable as $$
  select
    p.id, p.title, p.description, p.difficulty, p.tags, p.roles, p.test_cases,
    1 - (p.embedding <=> query_embedding) as similarity
  from problems p
  where p.embedding is not null
    and (match_role is null       or match_role = any(p.roles))
    and (match_difficulty is null or p.difficulty = match_difficulty)
    and (filter_tags is null      or p.tags && filter_tags)
    and (p.id <> all(exclude_ids))
  order by p.embedding <=> query_embedding
  limit match_count;
$$;

-- =====================================================================
-- user_problem_history  — tracks which problems a user has seen/attempted
-- =====================================================================
create table if not exists user_problem_history (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null references users(id) on delete cascade,
  problem_id  uuid not null references problems(id) on delete cascade,
  attempted_at timestamptz not null default now(),
  completed   boolean not null default false,
  score       int check (score is null or score between 0 and 100),
  unique (user_id, problem_id)
);
create index if not exists idx_uph_user on user_problem_history(user_id);
create index if not exists idx_uph_problem on user_problem_history(problem_id);

-- =====================================================================
-- Notes
-- ---------------------------------------------------------------------
-- Row Level Security: Clerk (not Supabase Auth) issues identities, so
-- auth.uid() is unavailable. Access the DB only from server-side route
-- handlers using the SERVICE ROLE key, and scope every query by user_id
-- in application code. If you later add Clerk↔Supabase JWT integration,
-- enable RLS and use a request.jwt.claims->>'sub' = user_id policy.
-- =====================================================================
